import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatPersonName,
  sortAlphabeticallyPtBr,
} from '../../common/utils/text-format.util';

const ptBrCollator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
});

interface TeamItem {
  id: string;
  name: string;
  color: string;
}

export interface StudentSession {
  userId: string;
  userName: string;       // Nome Completo
  nickname: string;       // Apelido do Telão
  document?: string;      // CPF ou Matrícula
  socketId: string;
  studentSessionId?: string;
  teamId?: string | null;
  teamName?: string | null;
  teamColor?: string | null;
}

interface ActiveQuestionState {
  quizId: string;
  quizType: string;
  quizTitle: string;
  questionId: string;
  questionIndex: number;
  totalQuestions: number;
  title: string;
  imageUrl?: string | null;
  type: string;
  timeLimitSeconds: number;
  durationMinutes?: number;
  options: any[];
  originalOptions?: any[];
  correctIndex?: number;
  correctIndexes?: number[];
  sliderConfig?: any;
  matchingPairs?: any[];
  questions?: any[];
  launchedAt: number;
}

interface ExamWarmupState {
  examTitle: string;
  seconds: number;
  startedAt: number;
}

interface RoomState {
  roomKey: string;             // Pode ser classId ou o PINCode de 6 dígitos
  pinCode?: string;
  quizId?: string;
  classId?: string | null;
  isTeamMode: boolean;
  teams: TeamItem[];
  students: { [userId: string]: StudentSession };
  currentTotalTime: number;
  currentQuestionIndex: number;
  currentQuestionState: ActiveQuestionState | null;
  activeFormalExam: any | null;
  examWarmup: ExamWarmupState | null;
  answersHistory: { [userId: string]: { [questionIndex: number]: boolean } };
  roundOptionVotes: { [userId: string]: number };
  roundMultiVotes: { [userId: string]: number[] };
  scores: {
    [userId: string]: {
      userId: string;
      userName: string;
      nickname: string;
      document?: string;
      score: number;
      streak: number;
      totalCorrect: number;
      lastRoundScore: number;
      lastRoundCorrect: boolean;
      teamId?: string | null;
      teamName?: string | null;
      teamColor?: string | null;
    };
  };
}

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  maxHttpBufferSize: 5e7, // 50MB para suportar imagens e schemas
})
export class SessionGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  // Mapa de salas em memória indexadas pela chave da sala (PIN ou classId)
  private rooms: { [roomKey: string]: RoomState } = {};

  constructor(private prisma: PrismaService) {}

  private normalizeDocument(doc?: string): string | null {
    const raw = String(doc || '').trim();
    if (!raw || raw.includes('@')) return null;
    const clean = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return clean.length > 0 ? clean : null;
  }

  private buildFallbackSlug(name: string): string {
    return (
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') || `aluno.${Date.now()}`
    );
  }

  handleConnection(client: Socket) {}

  handleDisconnect(client: Socket) {
    for (const roomKey of Object.keys(this.rooms)) {
      const room = this.rooms[roomKey];
      for (const studentKey of Object.keys(room.students)) {
        if (room.students[studentKey].socketId === client.id) {
          delete room.students[studentKey];
          this.broadcastRoomStatus(roomKey);
          break;
        }
      }
    }
  }

  // Remove o aluno da memória ativa quando sua matrícula for excluída pelo professor
  public removeStudentFromMemory(userId: string, classId?: string) {
    for (const roomKey of Object.keys(this.rooms)) {
      const room = this.rooms[roomKey];
      if (!classId || room.classId === classId || roomKey === classId) {
        for (const key of Object.keys(room.students)) {
          const st = room.students[key];
          if (st.userId === userId || key === userId) {
            delete room.students[key];
            delete room.scores[st.userId];
            break;
          }
        }
        this.broadcastRoomStatus(roomKey);
      }
    }
  }

  // Limpa todos os alunos da sala em memória
  public clearRoomMemory(classId: string) {
    for (const roomKey of Object.keys(this.rooms)) {
      const room = this.rooms[roomKey];
      if (room.classId === classId || roomKey === classId) {
        room.students = {};
        room.scores = {};
        room.answersHistory = {};
        room.roundOptionVotes = {};
        room.roundMultiVotes = {};
        room.activeFormalExam = null;
        room.examWarmup = null;
        this.broadcastRoomStatus(roomKey);
      }
    }
  }

  private getOrCreateRoom(roomKey: string): RoomState {
    if (!this.rooms[roomKey]) {
      this.rooms[roomKey] = {
        roomKey,
        isTeamMode: false,
        teams: [],
        students: {},
        currentTotalTime: 60,
        currentQuestionIndex: 0,
        currentQuestionState: null,
        activeFormalExam: null,
        examWarmup: null,
        answersHistory: {},
        roundOptionVotes: {},
        roundMultiVotes: {},
        scores: {},
      };
    }
    return this.rooms[roomKey];
  }

  // Resolve a chave primária canônica da sala (UUID da turma quando existir)
  private async resolvePrimaryRoomKey(
    rawKey?: string,
    classId?: string,
  ): Promise<{ primaryKey: string; foundClass: any | null }> {
    const activeKey = rawKey || classId || '';
    if (!activeKey) return { primaryKey: '', foundClass: null };

    const foundClass = await this.prisma.class.findFirst({
      where: {
        OR: [
          ...(classId ? [{ id: classId }] : []),
          { id: activeKey },
          { code: activeKey },
        ],
      },
    });

    const primaryKey = foundClass?.id || classId || activeKey;
    return { primaryKey, foundClass };
  }

  private broadcastRoomStatus(roomKey: string) {
    const room = this.rooms[roomKey];
    if (!room) return;

    const studentList = sortAlphabeticallyPtBr(
      Object.values(room.students).map((s) => {
        const formattedName = formatPersonName(s.userName) || s.userName;
        const formattedNickname =
          formatPersonName(s.nickname) || formattedName.split(' ')[0];

        return {
          userId: s.userId,
          userName: formattedName,
          nickname: formattedNickname,
          document: s.document,
          teamName: s.teamName,
          teamColor: s.teamColor,
        };
      }),
      (s) => s.userName,
    );

    const payload = {
      roomKey,
      classId: room.classId,
      pinCode: room.pinCode,
      isTeamMode: room.isTeamMode,
      students: studentList,
      totalStudents: studentList.length,
    };

    this.server.to(roomKey).emit('room_status', payload);
    this.server.to(`room_${roomKey}`).emit('room_status', payload);
  }

  // 1. CRIAÇÃO DE SESSÃO INDEPENDENTE VIA PIN
  @SubscribeMessage('create_pin_session')
  async handleCreatePinSession(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { quizId: string; classId?: string },
  ) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: data.quizId },
      include: { questions: { include: { options: true } } },
    });

    if (!quiz) {
      client.emit('error_message', { message: 'Atividade não encontrada.' });
      return;
    }

    let pin = Math.floor(100000 + Math.random() * 900000).toString();
    while (await this.prisma.quizSession.findUnique({ where: { pinCode: pin } })) {
      pin = Math.floor(100000 + Math.random() * 900000).toString();
    }

    const sessionRecord = await this.prisma.quizSession.create({
      data: {
        pinCode: pin,
        quizId: quiz.id,
        classId: data.classId || undefined,
        isLive: true,
      },
    });

    const room = this.getOrCreateRoom(pin);
    room.pinCode = pin;
    room.quizId = quiz.id;
    room.classId = data.classId || null;

    client.join(pin);
    client.join(`room_${pin}`);

    client.emit('session_created', {
      sessionId: sessionRecord.id,
      pinCode: pin,
      quizId: quiz.id,
      quizTitle: quiz.title,
      quizType: quiz.type,
      totalQuestions: quiz.questions.length,
    });
  }

  // 2. ENTRADA DO ALUNO (COM FORMATAÇÃO PT-BR, ANTI-DUPLICIDADE E SINCRONIZAÇÃO PARA ATRASADOS)
  @SubscribeMessage('join_room')
  async handleJoinRoom(
    @MessageBody()
    data: {
      roomKey?: string;
      classId?: string;
      pinCode?: string;
      fullName: string;
      nickname: string;
      document?: string;
      userId?: string;
      studentSessionId?: string;
      role?: string;
      teamId?: string;
      teamName?: string;
      teamColor?: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const activeKey = data.pinCode || data.roomKey || data.classId;
    if (!activeKey) return;

    const { primaryKey: primaryRoomKey, foundClass } = await this.resolvePrimaryRoomKey(
      activeKey,
      data.classId,
    );

    client.join(activeKey);
    client.join(`room_${activeKey}`);
    if (primaryRoomKey && primaryRoomKey !== activeKey) {
      client.join(primaryRoomKey);
      client.join(`room_${primaryRoomKey}`);
    }

    const room = this.getOrCreateRoom(primaryRoomKey);
    room.classId = foundClass?.id || room.classId || primaryRoomKey;
    if (data.pinCode) room.pinCode = data.pinCode;

    if (data.role !== 'PROFESSOR') {
      const cleanDoc = this.normalizeDocument(data.document);
      const docLower = cleanDoc ? cleanDoc.toLowerCase() : null;
      const cleanName = formatPersonName(data.fullName) || 'Aluno';
      const cleanNickname = formatPersonName(data.nickname) || cleanName.split(' ')[0];

      // 1) Busca segura por ID ou Documento (evita puxar homônimo de outra turma ou PROFESSOR)
      let userRecord: any = null;

      if (data.userId) {
        userRecord = await this.prisma.user.findUnique({
          where: { id: data.userId },
        });
      }

      if (!userRecord && cleanDoc) {
        userRecord = await this.prisma.user.findFirst({
          where: {
            OR: [
              { document: { equals: cleanDoc, mode: 'insensitive' } },
              { email: { equals: `${docLower}@aluno.myclasspluss.local`, mode: 'insensitive' } },
              { email: { equals: `${docLower}@aluno.myclasspluss.com`, mode: 'insensitive' } },
            ],
          },
        });
      }

      // 2) Se não achou por ID/documento, procura aluno pré-matriculado na própria turma com o mesmo nome
      if (!userRecord && foundClass) {
        const preEnrolled = await this.prisma.enrollment.findFirst({
          where: {
            classId: foundClass.id,
            user: {
              role: 'ALUNO',
              name: { equals: cleanName, mode: 'insensitive' },
              ...(cleanDoc ? { document: null } : {}),
            },
          },
          include: { user: true },
        });
        if (preEnrolled?.user) {
          userRecord = preEnrolled.user;
        }
      }

      // 3) Fallback para sessão aberta sem turma e sem documento
      if (!userRecord && !foundClass && !cleanDoc) {
        userRecord = await this.prisma.user.findFirst({
          where: {
            role: 'ALUNO',
            name: { equals: cleanName, mode: 'insensitive' },
          },
        });
      }

      if (!userRecord) {
        const baseEmailSlug = docLower || this.buildFallbackSlug(cleanName);
        let candidateEmail = `${baseEmailSlug}@aluno.myclasspluss.com`;

        try {
          userRecord = await this.prisma.user.create({
            data: {
              name: cleanName,
              nickname: cleanNickname,
              document: cleanDoc || null,
              email: candidateEmail,
              passwordHash: '$2b$10$DefaultStudentAutoRegisteredPasswordHash...',
              role: 'ALUNO',
            },
          });
        } catch (error: any) {
          if (error?.code === 'P2002') {
            candidateEmail = `${baseEmailSlug}.${Date.now()}@aluno.myclasspluss.com`;
            userRecord = await this.prisma.user.create({
              data: {
                name: cleanName,
                nickname: cleanNickname,
                document: null,
                email: candidateEmail,
                passwordHash: '$2b$10$DefaultStudentAutoRegisteredPasswordHash...',
                role: 'ALUNO',
              },
            });
          } else {
            throw error;
          }
        }
      } else if (userRecord.role === 'ALUNO') {
        const updatePatch: any = {};
        const currentFormatted = formatPersonName(userRecord.name) || userRecord.name;

        if (cleanName !== 'Aluno' && cleanName !== userRecord.name) {
          updatePatch.name = cleanName;
        } else if (currentFormatted !== userRecord.name) {
          updatePatch.name = currentFormatted;
        }

        if (cleanNickname && cleanNickname !== userRecord.nickname) {
          updatePatch.nickname = cleanNickname;
        }

        if (cleanDoc && !userRecord.document) {
          updatePatch.document = cleanDoc;
        }

        if (Object.keys(updatePatch).length > 0) {
          userRecord = await this.prisma.user
            .update({
              where: { id: userRecord.id },
              data: updatePatch,
            })
            .catch(() => userRecord);
        }
      }

      const effectiveUserId = userRecord.id;
      const effectiveName = formatPersonName(userRecord.name) || cleanName;
      const effectiveNickname =
        cleanNickname || formatPersonName(userRecord.nickname) || effectiveName.split(' ')[0];
      const effectiveDocument = cleanDoc || userRecord.document || undefined;

      if (foundClass) {
        await this.prisma.enrollment
          .upsert({
            where: {
              userId_classId: {
                userId: effectiveUserId,
                classId: foundClass.id,
              },
            },
            create: {
              userId: effectiveUserId,
              classId: foundClass.id,
            },
            update: {},
          })
          .catch(() => {});
      }

      for (const existingKey of Object.keys(room.students)) {
        const existingStudent = room.students[existingKey];
        if (
          existingStudent.userId === effectiveUserId ||
          (effectiveDocument &&
            existingStudent.document &&
            existingStudent.document.toUpperCase() === effectiveDocument.toUpperCase()) ||
          (!effectiveDocument &&
            !existingStudent.document &&
            existingStudent.userName.toLowerCase() === effectiveName.toLowerCase())
        ) {
          delete room.students[existingKey];
        }
      }

      room.students[effectiveUserId] = {
        userId: effectiveUserId,
        userName: effectiveName,
        nickname: effectiveNickname,
        document: effectiveDocument,
        socketId: client.id,
        studentSessionId: data.studentSessionId || `session_${effectiveUserId}`,
        teamId: data.teamId || null,
        teamName: data.teamName || null,
        teamColor: data.teamColor || null,
      };

      if (!room.scores[effectiveUserId]) {
        room.scores[effectiveUserId] = {
          userId: effectiveUserId,
          userName: effectiveName,
          nickname: effectiveNickname,
          document: effectiveDocument,
          score: 0,
          streak: 0,
          totalCorrect: 0,
          lastRoundScore: 0,
          lastRoundCorrect: false,
          teamId: data.teamId || null,
          teamName: data.teamName || null,
          teamColor: data.teamColor || null,
        };
      } else {
        room.scores[effectiveUserId].userName = effectiveName;
        room.scores[effectiveUserId].nickname = effectiveNickname;
        room.scores[effectiveUserId].document = effectiveDocument;
      }

      // Entrega imediata e individual da avaliação em andamento (somente para o aluno atrasado)
      if (room.activeFormalExam) {
        const totalSecs = (Number(room.activeFormalExam.durationMinutes) || 45) * 60;
        const elapsedSecs = room.activeFormalExam.launchedAt
          ? Math.floor((Date.now() - room.activeFormalExam.launchedAt) / 1000)
          : 0;
        const remainingSecs = Math.max(60, totalSecs - elapsedSecs);

        const syncedExamPayload = {
          ...room.activeFormalExam,
          timeLimitSeconds: remainingSecs,
          remainingSeconds: remainingSecs,
          durationMinutes: Math.max(1, Math.ceil(remainingSecs / 60)),
        };

        client.emit('formal_exam_launched', syncedExamPayload);
        client.emit('question_launched', syncedExamPayload);
      } else if (room.examWarmup) {
        const elapsedWarmup = Math.floor((Date.now() - room.examWarmup.startedAt) / 1000);
        const remainingWarmup = room.examWarmup.seconds - elapsedWarmup;
        if (remainingWarmup > 0) {
          client.emit('exam_warmup', {
            classId: primaryRoomKey,
            examTitle: room.examWarmup.examTitle,
            seconds: remainingWarmup,
          });
        } else {
          room.examWarmup = null;
        }
      } else if (room.currentQuestionState) {
        const elapsedSecs = Math.floor((Date.now() - room.currentQuestionState.launchedAt) / 1000);
        const remainingSecs = Math.max(0, room.currentQuestionState.timeLimitSeconds - elapsedSecs);

        if (remainingSecs > 0) {
          client.emit('question_launched', {
            ...room.currentQuestionState,
            timeLimitSeconds: remainingSecs,
          });
        }
      }
    }

    this.broadcastRoomStatus(primaryRoomKey);
    if (activeKey !== primaryRoomKey) {
      this.broadcastRoomStatus(activeKey);
    }
  }

  // 2.5. AQUECIMENTO / CONTAGEM REGRESSIVA DE 8 SEGUNDOS ANTES DA AVALIAÇÃO FORMAL
  @SubscribeMessage('exam_warmup')
  async handleExamWarmup(
    @MessageBody()
    data: {
      roomKey?: string;
      classId?: string;
      pinCode?: string;
      examTitle: string;
      seconds?: number;
    },
  ) {
    const rawKey = data.pinCode || data.roomKey || data.classId;
    if (!rawKey) return;

    const { primaryKey } = await this.resolvePrimaryRoomKey(rawKey, data.classId);
    const room = this.getOrCreateRoom(primaryKey);
    const seconds = Number(data.seconds) || 8;

    room.examWarmup = {
      examTitle: data.examTitle || 'Avaliação Oficial',
      seconds,
      startedAt: Date.now(),
    };

    const payload = {
      classId: primaryKey,
      examTitle: room.examWarmup.examTitle,
      seconds,
    };

    this.server.to(primaryKey).emit('exam_warmup', payload);
    this.server.to(`room_${primaryKey}`).emit('exam_warmup', payload);
    if (rawKey !== primaryKey) {
      this.server.to(rawKey).emit('exam_warmup', payload);
      this.server.to(`room_${rawKey}`).emit('exam_warmup', payload);
    }
  }

  // 3. LANÇAMENTO DA AVALIAÇÃO FORMAL
  @SubscribeMessage('launch_formal_exam')
  async handleLaunchFormalExam(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: any,
  ) {
    const rawKey = data.pinCode || data.roomKey || data.classId;
    if (!rawKey) return;

    const { primaryKey: roomKey } = await this.resolvePrimaryRoomKey(rawKey, data.classId);
    const room = this.getOrCreateRoom(roomKey);
    room.classId = roomKey;
    room.examWarmup = null;

    let payload = data;

    if (!data.questions || data.questions.length === 0) {
      const fullExam = await this.prisma.quiz.findUnique({
        where: { id: data.quizId },
        include: {
          questions: {
            orderBy: { order: 'asc' },
            include: { options: true },
          },
        },
      });

      if (!fullExam) {
        client.emit('error_message', { message: 'Avaliação não encontrada.' });
        return;
      }

      payload = {
        roomKey,
        classId: roomKey,
        quizId: fullExam.id,
        id: fullExam.id,
        quizTitle: fullExam.title,
        title: fullExam.title,
        quizType: 'AVALIACAO',
        type: 'AVALIACAO',
        durationMinutes: fullExam.durationMinutes || 45,
        totalQuestions: fullExam.questions.length,
        questionIndex: 0,
        timeLimitSeconds: (fullExam.durationMinutes || 45) * 60,
        questions: fullExam.questions,
      };
    }

    const enrichedPayload = {
      ...payload,
      classId: roomKey,
      roomKey,
      launchedAt: Date.now(),
    };

    room.activeFormalExam = enrichedPayload;
    room.currentQuestionState = null;

    this.server.to(roomKey).emit('formal_exam_launched', enrichedPayload);
    this.server.to(`room_${roomKey}`).emit('formal_exam_launched', enrichedPayload);
    this.server.to(roomKey).emit('question_launched', enrichedPayload);
    this.server.to(`room_${roomKey}`).emit('question_launched', enrichedPayload);

    if (rawKey !== roomKey) {
      this.server.to(rawKey).emit('formal_exam_launched', enrichedPayload);
      this.server.to(`room_${rawKey}`).emit('formal_exam_launched', enrichedPayload);
      this.server.to(rawKey).emit('question_launched', enrichedPayload);
      this.server.to(`room_${rawKey}`).emit('question_launched', enrichedPayload);
    }
  }

  // 3.5. ENCERRAMENTO DA AVALIAÇÃO FORMAL (LIMPA ESTADO ATIVO PARA FUTUROS ACESSOS)
  @SubscribeMessage('finish_formal_exam')
  async handleFinishFormalExam(
    @MessageBody() data: { roomKey?: string; classId?: string; pinCode?: string },
  ) {
    const rawKey = data.pinCode || data.roomKey || data.classId;
    if (!rawKey) return;

    const { primaryKey } = await this.resolvePrimaryRoomKey(rawKey, data.classId);
    const room = this.rooms[primaryKey];
    if (room) {
      room.activeFormalExam = null;
      room.examWarmup = null;
    }

    this.server.to(primaryKey).emit('formal_exam_ended', { classId: primaryKey });
    this.server.to(`room_${primaryKey}`).emit('formal_exam_ended', { classId: primaryKey });
  }

  // 4. LANÇAMENTO DE QUIZ GAMIFICADO (COM RESET DE RODADAS E SUPORTE A REPETIÇÃO)
  @SubscribeMessage('launch_question')
  handleLaunchQuestion(
    @MessageBody()
    data: {
      roomKey?: string;
      classId?: string;
      pinCode?: string;
      quizId: string;
      quizType: string;
      quizTitle?: string;
      questionId: string;
      questionIndex: number;
      totalQuestions: number;
      title: string;
      imageUrl?: string | null;
      type: string;
      timeLimitSeconds: number;
      durationMinutes?: number;
      options: any[];
      sliderConfig?: any;
      matchingPairs?: any;
      questions?: any[];
    },
  ) {
    const roomKey = data.pinCode || data.roomKey || data.classId;
    if (!roomKey) return;

    const room = this.getOrCreateRoom(roomKey);
    room.activeFormalExam = null;
    room.examWarmup = null;
    room.currentTotalTime = Number(data.timeLimitSeconds) || 60;
    room.currentQuestionIndex = Number(data.questionIndex) || 0;

    // Limpeza dos votos da rodada atual para permitir repetição do quiz
    room.roundOptionVotes = {};
    room.roundMultiVotes = {};

    // Limpa o registro desta questão específica para todos os alunos (permite responder novamente)
    Object.keys(room.answersHistory).forEach((uid) => {
      if (room.answersHistory[uid]) {
        delete room.answersHistory[uid][room.currentQuestionIndex];
      }
    });

    let parsedSliderConfig = data.sliderConfig || null;
    if (typeof parsedSliderConfig === 'string') {
      try {
        parsedSliderConfig = JSON.parse(parsedSliderConfig);
      } catch (e) {
        parsedSliderConfig = null;
      }
    }

    let parsedMatchingPairs = data.matchingPairs || null;
    if (typeof parsedMatchingPairs === 'string') {
      try {
        parsedMatchingPairs = JSON.parse(parsedMatchingPairs);
      } catch (e) {
        parsedMatchingPairs = null;
      }
    }

    // Fallback: se matchingPairs veio vazio mas a questão é MATCHING e options possui itens
    if (
      (!parsedMatchingPairs || parsedMatchingPairs.length === 0) &&
      data.type === 'MATCHING' &&
      data.options &&
      data.options.length > 0
    ) {
      parsedMatchingPairs = data.options.map((opt: any, idx: number) => {
        if (opt.left && opt.right) {
          return { id: String(opt.id || idx + 1), left: opt.left, right: opt.right };
        }
        const text = opt.text || '';
        const parts = text.includes('⇄') ? text.split('⇄') : text.split(':');
        return {
          id: String(opt.id || idx + 1),
          left: parts[0]?.trim() || `Item ${idx + 1}`,
          right: parts[1]?.trim() || `Definição ${idx + 1}`,
        };
      });
    }

    const originalOptions = [...(data.options || [])].sort(
      (a, b) => (a.correctOrder ?? 0) - (b.correctOrder ?? 0),
    );

    let correctIndex: number | undefined = undefined;
    const correctIndexes: number[] = [];

    if (Array.isArray(data.options)) {
      data.options.forEach((opt: any, idx: number) => {
        if (opt.isCorrect === true) {
          correctIndexes.push(idx);
          if (correctIndex === undefined) correctIndex = idx;
        }
      });
    }

    const questionPayload: ActiveQuestionState = {
      quizId: data.quizId,
      quizType: data.quizType || 'QUIZ_INTERATIVO',
      quizTitle: data.quizTitle || data.title,
      questionId: data.questionId,
      questionIndex: room.currentQuestionIndex,
      totalQuestions: data.totalQuestions,
      title: data.title,
      imageUrl: data.imageUrl || null,
      type: data.type,
      timeLimitSeconds: room.currentTotalTime,
      durationMinutes: data.durationMinutes || 45,
      options: data.options || [],
      originalOptions: originalOptions,
      correctIndex,
      correctIndexes,
      sliderConfig: parsedSliderConfig,
      matchingPairs: parsedMatchingPairs,
      questions: data.questions || undefined,
      launchedAt: Date.now(),
    };

    room.currentQuestionState = questionPayload;

    // Se for o início do quiz (questão 1), zera o histórico de pontuações e acertos acumulados
    if (room.currentQuestionIndex === 0) {
      room.answersHistory = {};
      Object.keys(room.scores).forEach((uid) => {
        room.scores[uid].score = 0;
        room.scores[uid].streak = 0;
        room.scores[uid].totalCorrect = 0;
        room.scores[uid].lastRoundScore = 0;
        room.scores[uid].lastRoundCorrect = false;
      });
    }

    this.server.to(roomKey).emit('question_launched', questionPayload);
    this.server.to(`room_${roomKey}`).emit('question_launched', questionPayload);

    const countPayload = {
      roomKey,
      classId: room.classId || roomKey,
      totalAnswers: 0,
    };
    this.server.to(roomKey).emit('answer_received_count', countPayload);
    this.server.to(`room_${roomKey}`).emit('answer_received_count', countPayload);
    if (room.classId && room.classId !== roomKey) {
      this.server.to(room.classId).emit('answer_received_count', countPayload);
      this.server.to(`room_${room.classId}`).emit('answer_received_count', countPayload);
    }
  }

  // 5. ENVIO DE RESPOSTA COM CORREÇÃO AUTOMÁTICA DE TODAS AS 7 MODALIDADES
  @SubscribeMessage('submit_answer')
  handleSubmitAnswer(
    @MessageBody()
    data: {
      roomKey?: string;
      classId?: string;
      pinCode?: string;
      userId: string;
      userName: string;
      questionIndex: number;
      isCorrect?: boolean;
      selectedOptionIndex?: number;
      selectedOptionsIndexes?: number[];
      matchingPairsAnswer?: { [leftId: string]: string };
      correctPairsCount?: number;
      totalPairsCount?: number;
      puzzleOrder?: any[];
      textAnswer?: string;
      sliderValue?: number;
      timeRemaining?: number;
      scoreEarned?: number;
      teamId?: string;
    },
  ) {
    const roomKey = data.pinCode || data.roomKey || data.classId;
    if (!roomKey) return;

    const room = this.getOrCreateRoom(roomKey);
    const uid = String(data.userId);
    const qIndex = Number(data.questionIndex) ?? room.currentQuestionIndex;

    if (!room.answersHistory[uid]) {
      room.answersHistory[uid] = {};
    }

    if (data.selectedOptionIndex !== undefined && data.selectedOptionIndex !== null) {
      room.roundOptionVotes[uid] = Number(data.selectedOptionIndex);
    }

    if (data.selectedOptionsIndexes && Array.isArray(data.selectedOptionsIndexes)) {
      room.roundMultiVotes[uid] = data.selectedOptionsIndexes;
    }

    let isCorrect = Boolean(data.isCorrect);
    const currentQ = room.currentQuestionState;

    if (currentQ) {
      if (currentQ.type === 'PUZZLE') {
        const originalOptions = currentQ.originalOptions || currentQ.options || [];
        const correctTexts = originalOptions.map((o: any) => o.text.trim().toLowerCase());
        const studentTexts = data.puzzleOrder || [];

        if (correctTexts.length > 0 && studentTexts.length === correctTexts.length) {
          isCorrect = correctTexts.every((txt: string, idx: number) => txt === studentTexts[idx]);
        } else {
          isCorrect = false;
        }
      } else if (currentQ.type === 'MULTI_SELECT') {
        const targetIndexes = currentQ.correctIndexes || [];
        const studentIndexes = data.selectedOptionsIndexes || [];

        if (targetIndexes.length > 0 && studentIndexes.length === targetIndexes.length) {
          isCorrect = targetIndexes.every((target) => studentIndexes.includes(target));
        } else {
          isCorrect = false;
        }
      } else if (currentQ.type === 'MATCHING') {
        if (data.correctPairsCount !== undefined && data.totalPairsCount !== undefined) {
          isCorrect = data.correctPairsCount === data.totalPairsCount && data.totalPairsCount > 0;
        } else if (data.matchingPairsAnswer && currentQ.matchingPairs) {
          const totalExpected = currentQ.matchingPairs.length;
          const answersGiven = data.matchingPairsAnswer;
          const correctOnes = Object.entries(answersGiven).filter(([lId, rId]) => lId === rId).length;
          isCorrect = correctOnes === totalExpected && totalExpected > 0;
        }
      }
    }

    room.answersHistory[uid][qIndex] = isCorrect;

    if (!room.scores[uid]) {
      const formattedName =
        formatPersonName(data.userName) ||
        formatPersonName(room.students[uid]?.userName) ||
        'Aluno';
      const formattedNickname =
        formatPersonName(room.students[uid]?.nickname) || formattedName.split(' ')[0];

      room.scores[uid] = {
        userId: uid,
        userName: formattedName,
        nickname: formattedNickname,
        document: room.students[uid]?.document,
        score: 0,
        streak: 0,
        totalCorrect: 0,
        lastRoundScore: 0,
        lastRoundCorrect: false,
        teamId: data.teamId || room.students[uid]?.teamId || null,
        teamName: room.students[uid]?.teamName || null,
        teamColor: room.students[uid]?.teamColor || null,
      };
    }

    let pointsThisRound = 0;
    if (isCorrect) {
      const timeRemaining = Number(data.timeRemaining) || 0;
      const totalTime = room.currentTotalTime || 60;
      const speedRatio = Math.max(0, Math.min(1, timeRemaining / totalTime));

      const basePoints = Math.round(500 + 500 * speedRatio);
      room.scores[uid].streak = (room.scores[uid].streak || 0) + 1;
      const currentStreak = room.scores[uid].streak;

      let streakBonus = 0;
      if (currentStreak === 2) streakBonus = 150;
      else if (currentStreak === 3) streakBonus = 300;
      else if (currentStreak >= 4) streakBonus = 500;

      pointsThisRound = basePoints + streakBonus;

      room.scores[uid].score += pointsThisRound;
      room.scores[uid].totalCorrect += 1;
      room.scores[uid].lastRoundScore = pointsThisRound;
      room.scores[uid].lastRoundCorrect = true;
    } else {
      room.scores[uid].streak = 0;
      room.scores[uid].lastRoundScore = 0;
      room.scores[uid].lastRoundCorrect = false;
    }

    const currentQAnswers = Object.values(room.answersHistory).filter(
      (h) => h[qIndex] !== undefined,
    ).length;

    const countPayload = {
      roomKey,
      classId: room.classId || roomKey,
      totalAnswers: currentQAnswers,
    };

    this.server.to(roomKey).emit('answer_received_count', countPayload);
    this.server.to(`room_${roomKey}`).emit('answer_received_count', countPayload);
    if (room.classId && room.classId !== roomKey) {
      this.server.to(room.classId).emit('answer_received_count', countPayload);
      this.server.to(`room_${room.classId}`).emit('answer_received_count', countPayload);
    }
  }

  // 6. FINALIZAR QUESTÃO / PLACAR E GABARITO NO TELÃO
  @SubscribeMessage('finish_question')
  async handleFinishQuestion(
    @MessageBody()
    data: {
      roomKey?: string;
      classId?: string;
      pinCode?: string;
      totalQuestions?: number;
      questionIndex?: number;
      isLastQuestion?: boolean;
    },
  ) {
    const roomKey = data.pinCode || data.roomKey || data.classId;
    if (!roomKey) return;

    const room = this.getOrCreateRoom(roomKey);
    const quizId = room.currentQuestionState?.quizId || room.quizId;
    const correctIndex = room.currentQuestionState?.correctIndex;
    const correctIndexes = room.currentQuestionState?.correctIndexes || [];
    const currentQIndex = Number(data.questionIndex) ?? room.currentQuestionIndex;

    const qType = room.currentQuestionState?.type || 'MULTIPLE_CHOICE';

    const totalAnswers = Object.keys(room.answersHistory).filter(
      (uid) => room.answersHistory[uid][currentQIndex] !== undefined,
    ).length;

    const totalCorrect = Object.keys(room.answersHistory).filter(
      (uid) => room.answersHistory[uid][currentQIndex] === true,
    ).length;

    const accuracyRate = totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : 0;

    // Votos clássicos de 1 opção
    const votes = Object.values(room.roundOptionVotes);
    let redVotes = votes.filter((v) => v === 0).length;
    let blueVotes = votes.filter((v) => v === 1).length;
    let yellowVotes = votes.filter((v) => v === 2).length;
    let greenVotes = votes.filter((v) => v === 3).length;

    // Votos agregados de múltipla seleção
    if (qType === 'MULTI_SELECT') {
      const multiVotesList = Object.values(room.roundMultiVotes);
      multiVotesList.forEach((selectedArr) => {
        if (selectedArr.includes(0)) redVotes++;
        if (selectedArr.includes(1)) blueVotes++;
        if (selectedArr.includes(2)) yellowVotes++;
        if (selectedArr.includes(3)) greenVotes++;
      });
    }

    const rawOptions = room.currentQuestionState?.options || [];
    const trueOption = rawOptions.find((o: any) => o.text?.trim().toLowerCase() === 'verdadeiro');
    const isTrueTheCorrectAnswer = Boolean(trueOption?.isCorrect);

    const trueOptionIndex = rawOptions.findIndex(
      (o: any) => o.text?.trim().toLowerCase() === 'verdadeiro',
    );
    const falseOptionIndex = rawOptions.findIndex(
      (o: any) => o.text?.trim().toLowerCase() === 'falso',
    );

    const trueVoteCount = votes.filter(
      (v) => v === (trueOptionIndex !== -1 ? trueOptionIndex : 0),
    ).length;
    const falseVoteCount = votes.filter(
      (v) => v === (falseOptionIndex !== -1 ? falseOptionIndex : 1),
    ).length;

    let activeSlider = room.currentQuestionState?.sliderConfig || null;
    if (typeof activeSlider === 'string') {
      try {
        activeSlider = JSON.parse(activeSlider);
      } catch (e) {
        activeSlider = null;
      }
    }

    const answerStats = {
      type: qType,
      totalAnswers,
      totalCorrect,
      accuracyRate,
      red: redVotes,
      blue: blueVotes,
      yellow: yellowVotes,
      green: greenVotes,
      trueVotes: trueVoteCount,
      falseVotes: falseVoteCount,
      isTrueCorrect: isTrueTheCorrectAnswer,
      correctIndexes,
      matchingPairs: room.currentQuestionState?.matchingPairs || [],
      sliderTarget: activeSlider?.target !== undefined ? Number(activeSlider.target) : 50,
      sliderMin: activeSlider?.min !== undefined ? Number(activeSlider.min) : 0,
      sliderMax: activeSlider?.max !== undefined ? Number(activeSlider.max) : 100,
      sliderTolerance: activeSlider?.tolerance !== undefined ? Number(activeSlider.tolerance) : 0,
      sliderUnit: activeSlider?.unit || '',
    };

    room.currentQuestionState = null;
    const totalQuestions = Number(data.totalQuestions) || currentQIndex + 1 || 1;

    const leaderboardPromises = Object.values(room.scores).map(async (s) => {
      const formattedName = formatPersonName(s.userName) || s.userName;
      const formattedNickname = formatPersonName(s.nickname) || formattedName.split(' ')[0];
      const normalizedDoc = this.normalizeDocument(s.document);

      const rawUserHistory = room.answersHistory[s.userId] || {};
      const completeAnswersMatrix: { [questionIndex: number]: boolean } = {};
      let calculatedCorrectCount = 0;

      for (let qIdx = 0; qIdx < totalQuestions; qIdx++) {
        const answeredCorrectly = rawUserHistory[qIdx] === true;
        completeAnswersMatrix[qIdx] = answeredCorrectly;
        if (answeredCorrectly) calculatedCorrectCount += 1;
      }

      let calculatedGrade = 0.0;
      if (totalQuestions > 0) {
        if (calculatedCorrectCount === totalQuestions) {
          calculatedGrade = 10.0;
        } else {
          calculatedGrade = Number(((calculatedCorrectCount / totalQuestions) * 10.0).toFixed(1));
        }
      }
      calculatedGrade = Math.max(0.0, Math.min(10.0, calculatedGrade));
      const isApproved = calculatedGrade >= 7.0;

      if (quizId) {
        try {
          const effectiveClassId = room.classId || undefined;
          const userRecord = await this.prisma.user.findFirst({
            where: {
              OR: [
                { id: s.userId },
                ...(normalizedDoc
                  ? [{ document: { equals: normalizedDoc, mode: 'insensitive' as const } }]
                  : []),
                {
                  AND: [
                    { role: 'ALUNO' },
                    { name: { equals: formattedName, mode: 'insensitive' as const } },
                  ],
                },
              ],
            },
          });

          if (userRecord) {
            const existingSub = await this.prisma.examSubmission.findFirst({
              where: {
                quizId,
                userId: userRecord.id,
                ...(effectiveClassId ? { classId: effectiveClassId } : {}),
              },
            });

            if (existingSub) {
              await this.prisma.examSubmission.update({
                where: { id: existingSub.id },
                data: {
                  totalScore: calculatedGrade,
                  totalCorrect: calculatedCorrectCount,
                  totalQuestions,
                  isApproved,
                },
              });
            } else {
              await this.prisma.examSubmission.create({
                data: {
                  quizId,
                  userId: userRecord.id,
                  classId: effectiveClassId,
                  totalScore: calculatedGrade,
                  totalCorrect: calculatedCorrectCount,
                  totalQuestions,
                  isApproved,
                  timeSpentSeconds: 0,
                },
              });
            }

            const isLast = Boolean(data.isLastQuestion || currentQIndex + 1 >= totalQuestions);
            if (isLast) {
              const livePayload = {
                quizId,
                classId: effectiveClassId,
                userId: userRecord.id,
                userName: formattedName,
                nickname: formattedNickname,
                document: normalizedDoc || userRecord.document || undefined,
                totalScore: calculatedGrade,
                totalCorrect: calculatedCorrectCount,
                totalQuestions,
                isApproved,
                timeSpentSeconds: 0,
                submittedAt: new Date(),
              };
              const targetRoom = effectiveClassId || roomKey;
              this.server.to(targetRoom).emit('exam_submitted_live', livePayload);
              this.server.to(`room_${targetRoom}`).emit('exam_submitted_live', livePayload);
              this.server.emit('exam_submitted_live', livePayload);
            }
          }
        } catch (err) {
          console.error('[SessionGateway] Erro ao consolidar nota acadêmica:', err);
        }
      }

      return {
        rank: 1,
        userId: s.userId,
        userName: formattedName,
        nickname: formattedNickname,
        document: normalizedDoc || s.document,
        teamName: room.students[s.userId]?.teamName || s.teamName || null,
        teamColor: room.students[s.userId]?.teamColor || s.teamColor || null,
        score: s.score,
        streak: s.streak || 0,
        roundScore: s.lastRoundScore,
        totalCorrect: calculatedCorrectCount,
        totalQuestions,
        totalGrade: calculatedGrade,
        isApproved,
        isCorrect: s.lastRoundCorrect,
        answersMap: completeAnswersMatrix,
      };
    });

    const leaderboard = await Promise.all(leaderboardPromises);
    leaderboard.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return ptBrCollator.compare(a.userName, b.userName);
    });
    leaderboard.forEach((item, index) => {
      item.rank = index + 1;
    });

    this.server.to(roomKey).emit('question_ended', {
      roomKey,
      classId: room.classId,
      isTeamMode: room.isTeamMode,
      leaderboard,
      answerStats,
      correctIndex,
      correctIndexes,
    });
  }

  // 7. VINCULAR SESSÃO E RESULTADOS A UMA TURMA
  @SubscribeMessage('bind_session_to_class')
  async handleBindSessionToClass(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomKey: string; classId: string },
  ) {
    const room = this.rooms[data.roomKey];
    if (!room) {
      client.emit('error_message', { message: 'Sessão não encontrada.' });
      return;
    }

    room.classId = data.classId;

    if (room.pinCode) {
      await this.prisma.quizSession.updateMany({
        where: { pinCode: room.pinCode },
        data: { classId: data.classId },
      });
    }

    for (const student of Object.values(room.students)) {
      const cleanDoc = this.normalizeDocument(student.document);
      const docLower = cleanDoc ? cleanDoc.toLowerCase() : null;

      const user = await this.prisma.user.findFirst({
        where: {
          OR: [
            ...(student.userId ? [{ id: student.userId }] : []),
            ...(cleanDoc
              ? [
                  { document: { equals: cleanDoc, mode: 'insensitive' as const } },
                  { email: { equals: `${docLower}@aluno.myclasspluss.local`, mode: 'insensitive' as const } },
                  { email: { equals: `${docLower}@aluno.myclasspluss.com`, mode: 'insensitive' as const } },
                ]
              : []),
          ],
        },
      });

      if (user) {
        await this.prisma.enrollment.upsert({
          where: {
            userId_classId: {
              userId: user.id,
              classId: data.classId,
            },
          },
          create: {
            userId: user.id,
            classId: data.classId,
          },
          update: {},
        });

        if (room.quizId) {
          await (this.prisma.examSubmission as any).updateMany({
            where: {
              quizId: room.quizId,
              userId: user.id,
            },
            data: { classId: data.classId },
          });
        }
      }
    }

    client.emit('session_bound_success', {
      classId: data.classId,
      enrolledCount: Object.keys(room.students).length,
    });

    this.broadcastRoomStatus(data.roomKey);
  }

  @SubscribeMessage('configure_teams')
  handleConfigureTeams(
    @MessageBody()
    data: {
      roomKey?: string;
      classId?: string;
      isTeamMode: boolean;
      teams: TeamItem[];
      autoAssign: boolean;
    },
  ) {
    const key = data.roomKey || data.classId;
    if (!key) return;

    const room = this.getOrCreateRoom(key);
    room.isTeamMode = data.isTeamMode;
    room.teams = (data.teams || []).map((t) => ({
      ...t,
      name: String(t.name || '').trim(),
    }));

    if (data.isTeamMode && data.autoAssign && room.teams.length > 0) {
      const sortedStudents = sortAlphabeticallyPtBr(
        Object.values(room.students),
        (s) => s.userName,
      );

      sortedStudents.forEach((student, idx) => {
        const uid = student.userId;
        const team = room.teams[idx % room.teams.length];
        room.students[uid].teamId = team.id;
        room.students[uid].teamName = team.name;
        room.students[uid].teamColor = team.color;

        if (room.scores[uid]) {
          room.scores[uid].teamId = team.id;
          room.scores[uid].teamName = team.name;
          room.scores[uid].teamColor = team.color;
        }
      });
    }

    this.broadcastRoomStatus(key);
  }

  @SubscribeMessage('close_room')
  handleCloseRoom(@MessageBody() data: { roomKey?: string; classId?: string }) {
    const key = data.roomKey || data.classId;
    if (key && this.rooms[key]) {
      delete this.rooms[key];
      this.server.to(key).emit('room_closed');
    }
  }

  @SubscribeMessage('reset_leaderboard')
  handleResetLeaderboard(@MessageBody() data: { roomKey?: string; classId?: string }) {
    const key = data.roomKey || data.classId;
    if (!key) return;

    const room = this.getOrCreateRoom(key);
    room.currentQuestionState = null;
    room.activeFormalExam = null;
    room.examWarmup = null;
    room.scores = {};
    room.answersHistory = {};
    room.roundOptionVotes = {};
    room.roundMultiVotes = {};

    Object.keys(room.students).forEach((uid) => {
      room.scores[uid] = {
        userId: uid,
        userName: formatPersonName(room.students[uid].userName) || room.students[uid].userName,
        nickname:
          formatPersonName(room.students[uid].nickname) ||
          room.students[uid].userName.split(' ')[0],
        document: room.students[uid].document,
        score: 0,
        streak: 0,
        totalCorrect: 0,
        lastRoundScore: 0,
        lastRoundCorrect: false,
        teamId: room.students[uid].teamId || null,
        teamName: room.students[uid].teamName || null,
        teamColor: room.students[uid].teamColor || null,
      };
    });

    this.server.to(key).emit('leaderboard_reset', { roomKey: key });
  }
}