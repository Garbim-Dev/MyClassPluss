import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Inject,
  forwardRef,
} from '@nestjs/common';

import {
  formatPersonName,
  formatAcademicTitle,
  sortAlphabeticallyPtBr,
} from '../../common/utils/text-format.util';

import { PrismaService } from '../../prisma/prisma.service';
import { SessionGateway } from '../session/session.gateway';
import * as QRCode from 'qrcode';
import * as os from 'os';

const ptBrCollator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
});

function getLocalNetworkIp(preferredIp?: string): string {
  if (preferredIp && preferredIp !== 'localhost' && preferredIp !== '127.0.0.1') {
    return preferredIp;
  }

  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        if (
          iface.address.startsWith('192.168.') ||
          iface.address.startsWith('10.') ||
          iface.address.startsWith('172.')
        ) {
          return iface.address;
        }
      }
    }
  }

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }

  return 'localhost';
}

@Injectable()
export class AcademicService {
  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => SessionGateway))
    private sessionGateway: SessionGateway,
  ) {}

  // =========================================================================
  // ⚡ HELPERS DE NORMALIZAÇÃO E FORMATAÇÃO
  // =========================================================================
  private normalizeAcademicName(name?: string): string {
    return formatAcademicTitle(name);
  }

  private normalizeSubjectName(name: string): string {
    return formatAcademicTitle(name);
  }

  private normalizeSubjectWorkload(workload: number, fallback = 40): number {
    const parsed = Number(workload);
    if (isNaN(parsed) || parsed <= 0) {
      return fallback;
    }
    return Math.floor(parsed);
  }

  private normalizeRoomName(name: string): string {
    return formatAcademicTitle(name);
  }

  private normalizeRoomCapacity(capacity?: number): number {
    const parsed = Number(capacity);
    if (isNaN(parsed) || parsed < 0) {
      return 0;
    }
    return Math.floor(parsed);
  }

  private normalizePersonName(name?: string): string {
    return formatPersonName(name);
  }

  private normalizeEmail(email?: string): string | null {
    const clean = String(email || '').trim().toLowerCase();
    return clean.length > 0 ? clean : null;
  }

  private normalizeDocument(doc?: string): string | null {
    const clean = String(doc || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return clean.length > 0 ? clean : null;
  }

  private formatDisplayPersonName(name?: string | null, fallback = 'Aluno'): string {
    const formatted = formatPersonName(name);
    return formatted || fallback;
  }

  // ⚡ Listar todas as instituições do professor logado (em ordem alfabética PT-BR)
  async listInstitutions(teacherId: string) {
    const institutions = await this.prisma.institution.findMany({
      where: { teacherId },
      include: {
        courses: {
          include: {
            classes: {
              include: {
                modules: { include: { subject: true } },
              },
            },
          },
        },
      },
    });

    const formatted = institutions.map((inst) => ({
      ...inst,
      name: formatAcademicTitle(inst.name),
      courses: sortAlphabeticallyPtBr(
        inst.courses.map((course) => ({
          ...course,
          name: formatAcademicTitle(course.name),
          classes: sortAlphabeticallyPtBr(
            course.classes.map((cls) => ({
              ...cls,
              modules: sortAlphabeticallyPtBr(
                cls.modules.map((mod) => ({
                  ...mod,
                  room: formatAcademicTitle(mod.room),
                  subject: mod.subject
                    ? { ...mod.subject, name: formatAcademicTitle(mod.subject.name) }
                    : mod.subject,
                })),
                (m) => m.subject?.name,
              ),
            })),
            (c) => c.code,
          ),
        })),
        (c) => c.name,
      ),
    }));

    return sortAlphabeticallyPtBr(formatted, (i) => i.name);
  }

  // ⚡ Criar nova Instituição
  async createInstitution(data: any, teacherId: string) {
    const cleanName = this.normalizeAcademicName(data.name);
    if (!cleanName) {
      throw new BadRequestException('Informe o nome da instituição.');
    }

    return this.prisma.institution.create({
      data: {
        name: cleanName,
        location: String(data.location || '').trim().replace(/\s+/g, ' '),
        description: String(data.description || '').trim(),
        teacherId,
      },
    });
  }

  // ⚡ Atualizar Instituição
  async updateInstitution(id: string, data: any, teacherId: string) {
    const institution = await this.prisma.institution.findUnique({
      where: { id },
    });

    if (!institution) {
      throw new NotFoundException('Instituição não encontrada.');
    }

    const cleanName =
      data.name !== undefined ? this.normalizeAcademicName(data.name) : institution.name;

    if (!cleanName) {
      throw new BadRequestException('Informe o nome da instituição.');
    }

    return this.prisma.institution.update({
      where: { id },
      data: {
        name: cleanName,
        location:
          data.location !== undefined
            ? String(data.location || '').trim().replace(/\s+/g, ' ')
            : institution.location,
        description:
          data.description !== undefined
            ? String(data.description || '').trim()
            : institution.description,
      },
    });
  }

  // ⚡ Excluir Instituição e seus cursos/turmas em cascata
  async deleteInstitution(id: string) {
    const institution = await this.prisma.institution.findUnique({
      where: { id },
    });

    if (!institution) {
      throw new NotFoundException('Instituição não encontrada.');
    }

    return this.prisma.institution.delete({
      where: { id },
    });
  }

  // ⚡ Listar Cursos por Instituição (em ordem alfabética PT-BR)
  async listCoursesByInstitution(institutionId: string) {
    const courses = await this.prisma.course.findMany({
      where: { institutionId },
      include: {
        classes: {
          include: {
            modules: { include: { subject: true } },
          },
        },
      },
    });

    const formatted = courses.map((course) => ({
      ...course,
      name: formatAcademicTitle(course.name),
      classes: sortAlphabeticallyPtBr(
        course.classes.map((cls) => ({
          ...cls,
          modules: sortAlphabeticallyPtBr(
            cls.modules.map((mod) => ({
              ...mod,
              room: formatAcademicTitle(mod.room),
              subject: mod.subject
                ? { ...mod.subject, name: formatAcademicTitle(mod.subject.name) }
                : mod.subject,
            })),
            (m) => m.subject?.name,
          ),
        })),
        (c) => c.code,
      ),
    }));

    return sortAlphabeticallyPtBr(formatted, (c) => c.name);
  }

  // ⚡ Criar Novo Curso vinculado a uma Instituição
  async createCourse(data: { name: string; workload: number; institutionId: string }) {
    const cleanName = this.normalizeAcademicName(data.name);
    if (!cleanName) {
      throw new BadRequestException('Informe o nome do curso.');
    }

    const rawWorkload = Number(data.workload);
    const safeWorkload =
      !isNaN(rawWorkload) && rawWorkload > 0
        ? Math.min(Math.floor(rawWorkload), 50000)
        : 1200;

    return this.prisma.course.create({
      data: {
        name: cleanName,
        workload: safeWorkload,
        institutionId: data.institutionId,
      },
    });
  }

  // ⚡ Atualizar Curso
  async updateCourse(id: string, data: { name: string; workload: number }) {
    const cleanName = this.normalizeAcademicName(data.name);
    if (!cleanName) {
      throw new BadRequestException('Informe o nome do curso.');
    }

    const rawWorkload = Number(data.workload);
    const safeWorkload =
      !isNaN(rawWorkload) && rawWorkload > 0
        ? Math.min(Math.floor(rawWorkload), 50000)
        : 1200;

    return this.prisma.course.update({
      where: { id },
      data: {
        name: cleanName,
        workload: safeWorkload,
      },
    });
  }

  // ⚡ Excluir Curso
  async deleteCourse(id: string) {
    return this.prisma.course.delete({
      where: { id },
    });
  }

  // ⚡ Criar nova Disciplina (bloqueia mesmo nome + mesma carga horária)
  async createSubject(data: { name: string; workload: number }) {
    const cleanName = this.normalizeSubjectName(data.name);
    if (!cleanName) {
      throw new BadRequestException('Informe o nome da disciplina.');
    }

    const safeWorkload = this.normalizeSubjectWorkload(data.workload, 40);

    const existing = await this.prisma.subject.findFirst({
      where: {
        name: { equals: cleanName, mode: 'insensitive' },
        workload: safeWorkload,
      },
    });

    if (existing) {
      throw new ConflictException(
        `Já existe a disciplina "${formatAcademicTitle(existing.name)}" com carga horária de ${safeWorkload}h.`,
      );
    }

    try {
      return await this.prisma.subject.create({
        data: {
          name: cleanName,
          workload: safeWorkload,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          `Já existe a disciplina "${cleanName}" com carga horária de ${safeWorkload}h.`,
        );
      }
      throw error;
    }
  }

  // ⚡ Atualizar Disciplina (bloqueia colisão com outra disciplina existente)
  async updateSubject(id: string, data: { name: string; workload: number }) {
    const current = await this.prisma.subject.findUnique({
      where: { id },
    });

    if (!current) {
      throw new NotFoundException('Disciplina não encontrada.');
    }

    const cleanName =
      data.name !== undefined ? this.normalizeSubjectName(data.name) : formatAcademicTitle(current.name);

    if (!cleanName) {
      throw new BadRequestException('Informe o nome da disciplina.');
    }

    const safeWorkload =
      data.workload !== undefined
        ? this.normalizeSubjectWorkload(data.workload, current.workload)
        : current.workload;

    const duplicate = await this.prisma.subject.findFirst({
      where: {
        id: { not: id },
        name: { equals: cleanName, mode: 'insensitive' },
        workload: safeWorkload,
      },
    });

    if (duplicate) {
      throw new ConflictException(
        `Já existe outra disciplina cadastrada como "${formatAcademicTitle(duplicate.name)}" com carga horária de ${safeWorkload}h.`,
      );
    }

    try {
      return await this.prisma.subject.update({
        where: { id },
        data: {
          name: cleanName,
          workload: safeWorkload,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          `Já existe outra disciplina cadastrada como "${cleanName}" com carga horária de ${safeWorkload}h.`,
        );
      }
      throw error;
    }
  }

  // ⚡ Excluir Disciplina
  async deleteSubject(id: string) {
    return this.prisma.subject.delete({
      where: { id },
    });
  }

  // ⚡ Criar Turma / Demanda completa
  async createDemand(data: any, teacherId: string) {
    const academicClass = await this.prisma.class.create({
      data: {
        code: String(data.classCode || '').trim(),
        courseId: data.courseId,
        teacherId: teacherId || undefined,
      },
    });

    let subjectId = data.subjectId;
    if (!subjectId && data.subjectName) {
      const cleanSubjectName = this.normalizeSubjectName(data.subjectName);
      const safeWorkload = this.normalizeSubjectWorkload(data.subjectWorkload, 40);

      let subject = await this.prisma.subject.findFirst({
        where: {
          name: { equals: cleanSubjectName, mode: 'insensitive' },
          workload: safeWorkload,
        },
      });

      if (!subject) {
        subject = await this.prisma.subject.create({
          data: {
            name: cleanSubjectName,
            workload: safeWorkload,
          },
        });
      }
      subjectId = subject.id;
    }

    if (subjectId) {
      await this.prisma.classModule.create({
        data: {
          classId: academicClass.id,
          subjectId,
          room: this.normalizeRoomName(data.room) || 'Sala Principal',
          shift: data.shift || 'MATUTINO',
          startTime: data.startTime || '07:30',
          endTime: data.endTime || '11:30',
          startDate: data.startDate ? new Date(data.startDate) : new Date(),
          endDate: data.endDate ? new Date(data.endDate) : new Date(),
        },
      });
    }

    return this.prisma.class.findUnique({
      where: { id: academicClass.id },
      include: {
        course: true,
        modules: { include: { subject: true } },
      },
    });
  }

  // ⚡ Atualizar dados de uma turma/demanda existente
  async updateDemand(classId: string, data: any, teacherId: string) {
    const academicClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
    });

    if (!academicClass) {
      throw new NotFoundException('Turma não encontrada.');
    }

    await this.prisma.class.update({
      where: { id: academicClass.id },
      data: {
        code: data.classCode ? String(data.classCode).trim() : academicClass.code,
        courseId: data.courseId || undefined,
      },
    });

    if (data.subjectId || data.room) {
      const existingModule = await this.prisma.classModule.findFirst({
        where: { classId: academicClass.id },
      });

      const formattedRoom = data.room ? this.normalizeRoomName(data.room) : undefined;

      if (existingModule) {
        await this.prisma.classModule.update({
          where: { id: existingModule.id },
          data: {
            subjectId: data.subjectId || existingModule.subjectId,
            room: formattedRoom || existingModule.room,
            shift: data.shift || existingModule.shift,
            startTime: data.startTime || existingModule.startTime,
            endTime: data.endTime || existingModule.endTime,
            startDate: data.startDate ? new Date(data.startDate) : undefined,
            endDate: data.endDate ? new Date(data.endDate) : undefined,
          },
        });
      } else if (data.subjectId) {
        await this.prisma.classModule.create({
          data: {
            classId: academicClass.id,
            subjectId: data.subjectId,
            room: formattedRoom || 'Sala Principal',
            shift: data.shift || 'MATUTINO',
            startTime: data.startTime || '07:30',
            endTime: data.endTime || '11:30',
            startDate: data.startDate ? new Date(data.startDate) : new Date(),
            endDate: data.endDate ? new Date(data.endDate) : new Date(),
          },
        });
      }
    }

    return this.prisma.class.findUnique({
      where: { id: academicClass.id },
      include: {
        course: true,
        modules: { include: { subject: true } },
      },
    });
  }

  // ⚡ Excluir turma e limpar dados em cascata com segurança (e da memória do Socket)
  async deleteDemand(classId: string) {
    const academicClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
    });

    if (!academicClass) {
      throw new NotFoundException('Turma não encontrada.');
    }

    const realClassId = academicClass.id;

    try {
      this.sessionGateway.clearRoomMemory(realClassId);
      if (academicClass.code) {
        this.sessionGateway.clearRoomMemory(academicClass.code);
      }
    } catch (e) {}

    await this.prisma.attendance.deleteMany({ where: { classId: realClassId } }).catch(() => {});
    await this.prisma.examSubmission.deleteMany({ where: { classId: realClassId } });
    await this.prisma.enrollment.deleteMany({ where: { classId: realClassId } });
    await this.prisma.classModule.deleteMany({ where: { classId: realClassId } });

    await this.prisma.class.delete({
      where: { id: realClassId },
    });

    return { message: 'Turma e todos os seus registros associados foram removidos com sucesso.' };
  }

  // ⚡ Listar Salas (formatadas e em ordem alfabética PT-BR)
  async listRooms() {
    const rooms = await this.prisma.room.findMany();
    const formatted = rooms.map((room) => ({
      ...room,
      name: formatAcademicTitle(room.name),
    }));
    return sortAlphabeticallyPtBr(formatted, (r) => r.name);
  }

  // ⚡ Criar nova Sala (bloqueia duplicidade ignorando maiúsculas/minúsculas e espaços extras)
  async createRoom(data: { name: string; capacity?: number; description?: string }) {
    const cleanName = this.normalizeRoomName(data.name);
    if (!cleanName) {
      throw new BadRequestException('Informe o nome da sala.');
    }

    const existing = await this.prisma.room.findFirst({
      where: {
        name: { equals: cleanName, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new ConflictException(
        `Já existe uma sala cadastrada como "${formatAcademicTitle(existing.name)}".`,
      );
    }

    try {
      return await this.prisma.room.create({
        data: {
          name: cleanName,
          capacity: this.normalizeRoomCapacity(data.capacity),
          description: (data.description || '').trim(),
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(`Já existe uma sala cadastrada como "${cleanName}".`);
      }
      throw error;
    }
  }

  // ⚡ Atualizar Sala (bloqueia colisão com outra sala existente)
  async updateRoom(id: string, data: { name: string; capacity?: number; description?: string }) {
    const current = await this.prisma.room.findUnique({
      where: { id },
    });

    if (!current) {
      throw new NotFoundException('Sala não encontrada.');
    }

    const cleanName =
      data.name !== undefined ? this.normalizeRoomName(data.name) : formatAcademicTitle(current.name);

    if (!cleanName) {
      throw new BadRequestException('Informe o nome da sala.');
    }

    const duplicate = await this.prisma.room.findFirst({
      where: {
        id: { not: id },
        name: { equals: cleanName, mode: 'insensitive' },
      },
    });

    if (duplicate) {
      throw new ConflictException(
        `Já existe outra sala cadastrada como "${formatAcademicTitle(duplicate.name)}".`,
      );
    }

    try {
      return await this.prisma.room.update({
        where: { id },
        data: {
          name: cleanName,
          capacity:
            data.capacity !== undefined
              ? this.normalizeRoomCapacity(data.capacity)
              : (current.capacity ?? 0),
          description:
            data.description !== undefined
              ? data.description.trim()
              : (current.description ?? ''),
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          `Já existe outra sala cadastrada como "${cleanName}".`,
        );
      }
      throw error;
    }
  }

  async deleteRoom(id: string) {
    return this.prisma.room.delete({
      where: { id },
    });
  }

  // ⚡ LISTAGEM DE TURMAS COM ALUNOS FORMATADOS E EM ORDEM ALFABÉTICA PT-BR
  async listClasses(teacherId: string) {
    const classes = await this.prisma.class.findMany({
      where: teacherId ? { teacherId } : {},
      include: {
        course: true,
        modules: { include: { subject: true } },
        enrollments: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                nickname: true,
                document: true,
                email: true,
                role: true,
              },
            },
          },
        },
      },
    });

    const formatted = classes.map((c) => {
      const validEnrollments = sortAlphabeticallyPtBr(
        c.enrollments
          .filter((e) => e.user !== null && e.user !== undefined)
          .map((e) => ({
            ...e,
            user: {
              ...e.user,
              name: formatPersonName(e.user.name),
              nickname: e.user.nickname
                ? formatPersonName(e.user.nickname)
                : formatPersonName(e.user.name).split(' ')[0],
            },
          })),
        (e) => e.user.name,
      );

      return {
        ...c,
        course: c.course ? { ...c.course, name: formatAcademicTitle(c.course.name) } : c.course,
        modules: sortAlphabeticallyPtBr(
          c.modules.map((m) => ({
            ...m,
            room: formatAcademicTitle(m.room),
            subject: m.subject
              ? { ...m.subject, name: formatAcademicTitle(m.subject.name) }
              : m.subject,
          })),
          (m) => m.subject?.name,
        ),
        enrollments: validEnrollments,
      };
    });

    return sortAlphabeticallyPtBr(formatted, (c) => c.code);
  }

  // ⚡ LISTAR TODOS OS ALUNOS CADASTRADOS NO SISTEMA (FORMATADOS E EM ORDEM ALFABÉTICA PT-BR)
  async listAllStudents(search?: string) {
    const where: any = { role: 'ALUNO' };

    if (search && search.trim() !== '') {
      const clean = search.trim();
      const cleanDoc = this.normalizeDocument(clean);
      where.OR = [
        { name: { contains: clean, mode: 'insensitive' } },
        { nickname: { contains: clean, mode: 'insensitive' } },
        { email: { contains: clean, mode: 'insensitive' } },
        ...(cleanDoc ? [{ document: { contains: cleanDoc, mode: 'insensitive' } }] : []),
      ];
    }

    const students = await this.prisma.user.findMany({
      where,
      include: {
        enrollments: {
          include: {
            class: {
              include: {
                course: true,
              },
            },
          },
        },
        examSubmissions: {
          select: {
            id: true,
            totalScore: true,
            isApproved: true,
          },
        },
        attendances: {
          select: {
            status: true,
          },
        },
      },
    });

    const mapped = students.map((st) => {
      const totalActivities = st.examSubmissions.length;
      const sumGrades = st.examSubmissions.reduce((acc, sub) => acc + Number(sub.totalScore ?? 0), 0);
      const averageGrade = totalActivities > 0 ? Number((sumGrades / totalActivities).toFixed(1)) : 0.0;

      const totalDays = st.attendances.length;
      const presentDays = st.attendances.filter((a) => a.status === 'PRESENTE' || a.status === 'JUSTIFICADO').length;
      const attendanceRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 100;

      const formattedName = formatPersonName(st.name);
      const formattedNickname = formatPersonName((st as any).nickname) || formattedName.split(' ')[0];

      return {
        id: st.id,
        name: formattedName,
        nickname: formattedNickname,
        document: (st as any).document || null,
        documentType: (st as any).documentType || 'CPF',
        email: st.email,
        createdAt: st.createdAt,
        classes: sortAlphabeticallyPtBr(
          st.enrollments.map((e) => ({
            classId: e.class.id,
            classCode: e.class.code,
            courseName: formatAcademicTitle(e.class.course?.name || 'Treinamento Técnico'),
          })),
          (c) => c.classCode,
        ),
        totalActivities,
        averageGrade,
        attendanceRate,
      };
    });

    return sortAlphabeticallyPtBr(mapped, (st) => st.name);
  }

  // ⚡ LISTAR ALUNOS MATRICULADOS EM UMA TURMA ESPECÍFICA (FORMATADOS E EM ORDEM ALFABÉTICA PT-BR)
  async listClassStudents(classId: string) {
    const targetClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      select: { id: true },
    });

    const realClassId = targetClass?.id || classId;

    const enrollments = await this.prisma.enrollment.findMany({
      where: { classId: realClassId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            nickname: true,
            document: true,
            email: true,
            role: true,
          },
        },
      },
    });

    const mapped = enrollments.map((e) => {
      const formattedName = formatPersonName(e.user.name);
      const formattedNickname = formatPersonName(e.user.nickname) || formattedName.split(' ')[0];

      return {
        enrollmentId: e.id,
        studentId: e.user.id,
        userId: e.user.id,
        name: formattedName,
        nickname: formattedNickname,
        document: (e.user as any).document || null,
        email: e.user.email,
        joinedAt: e.createdAt,
      };
    });

    return sortAlphabeticallyPtBr(mapped, (st) => st.name);
  }

  // ⚡ ATUALIZAR DADOS DO ALUNO (formata nome/apelido e bloqueia colisão de documento ou e-mail)
  async updateStudent(
    studentId: string,
    data: { name?: string; email?: string; nickname?: string; document?: string },
  ) {
    const current = await this.prisma.user.findUnique({
      where: { id: studentId },
    });

    if (!current) {
      throw new NotFoundException('Aluno não encontrado.');
    }

    const cleanName =
      data.name !== undefined ? this.normalizePersonName(data.name) : formatPersonName(current.name);

    if (!cleanName) {
      throw new BadRequestException('Informe o nome completo do aluno.');
    }

    const cleanNickname =
      data.nickname !== undefined
        ? this.normalizePersonName(data.nickname) || null
        : current.nickname
        ? formatPersonName(current.nickname)
        : null;

    const cleanEmail =
      data.email !== undefined ? this.normalizeEmail(data.email) : current.email;

    const cleanDocument =
      data.document !== undefined
        ? this.normalizeDocument(data.document)
        : current.document;

    if (cleanDocument) {
      const docOwner = await this.prisma.user.findFirst({
        where: {
          id: { not: studentId },
          document: { equals: cleanDocument, mode: 'insensitive' },
        },
      });
      if (docOwner) {
        throw new ConflictException(
          `O documento informado já está vinculado ao aluno "${formatPersonName(docOwner.name)}".`,
        );
      }
    }

    if (cleanEmail) {
      const emailOwner = await this.prisma.user.findFirst({
        where: {
          id: { not: studentId },
          email: { equals: cleanEmail, mode: 'insensitive' },
        },
      });
      if (emailOwner) {
        throw new ConflictException(
          `O e-mail "${cleanEmail}" já está vinculado ao aluno "${formatPersonName(emailOwner.name)}".`,
        );
      }
    }

    try {
      return await this.prisma.user.update({
        where: { id: studentId },
        data: {
          name: cleanName,
          nickname: cleanNickname,
          email: cleanEmail,
          document: cleanDocument,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          'Já existe outro aluno cadastrado com este mesmo documento ou e-mail.',
        );
      }
      throw error;
    }
  }

  // ⚡ MATRICULAR ALUNO MANUALMENTE PELO PROFESSOR (formata dados, reaproveita cadastro global e bloqueia duplicidade)
  async enrollStudentManual(
    classId: string,
    data: { name: string; email?: string; nickname?: string; document?: string },
  ) {
    const targetClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      select: { id: true },
    });

    if (!targetClass) {
      throw new NotFoundException('Turma não encontrada.');
    }

    const realClassId = targetClass.id;
    const cleanName = this.normalizePersonName(data.name);

    if (!cleanName) {
      throw new BadRequestException('Informe o nome completo do aluno.');
    }

    const cleanNickname = this.normalizePersonName(data.nickname) || cleanName.split(' ')[0];
    const cleanEmail = this.normalizeEmail(data.email);
    const cleanDocument = this.normalizeDocument(data.document);

    // 1. Procura cadastro existente por documento e por e-mail (normalizados)
    const [userByDoc, userByEmail] = await Promise.all([
      cleanDocument
        ? this.prisma.user.findFirst({
            where: { document: { equals: cleanDocument, mode: 'insensitive' } },
          })
        : Promise.resolve(null),
      cleanEmail
        ? this.prisma.user.findFirst({
            where: { email: { equals: cleanEmail, mode: 'insensitive' } },
          })
        : Promise.resolve(null),
    ]);

    if (userByDoc && userByEmail && userByDoc.id !== userByEmail.id) {
      throw new ConflictException(
        `Conflito de cadastro: o documento pertence a "${formatPersonName(userByDoc.name)}" e o e-mail pertence a "${formatPersonName(userByEmail.name)}".`,
      );
    }

    let student = userByDoc || userByEmail;

    if (student) {
      const alreadyEnrolled = await this.prisma.enrollment.findUnique({
        where: {
          userId_classId: {
            userId: student.id,
            classId: realClassId,
          },
        },
      });

      if (alreadyEnrolled) {
        throw new ConflictException(
          `O aluno "${formatPersonName(student.name)}" já está matriculado nesta turma.`,
        );
      }

      // Complementa campos ausentes e padroniza capitalização do cadastro reaproveitado
      const updatePatch: any = {};
      const formattedExistingName = formatPersonName(student.name);
      if (formattedExistingName && formattedExistingName !== student.name) {
        updatePatch.name = formattedExistingName;
      }
      if (!student.document && cleanDocument) updatePatch.document = cleanDocument;
      if (!student.nickname && cleanNickname) updatePatch.nickname = cleanNickname;
      if (!student.email && cleanEmail) updatePatch.email = cleanEmail;

      if (Object.keys(updatePatch).length > 0) {
        student = await this.prisma.user.update({
          where: { id: student.id },
          data: updatePatch,
        });
      }
    } else {
      const sameNameInClass = await this.prisma.enrollment.findFirst({
        where: {
          classId: realClassId,
          user: {
            name: { equals: cleanName, mode: 'insensitive' },
          },
        },
        include: {
          user: { select: { name: true, document: true } },
        },
      });

      if (sameNameInClass && (!cleanDocument || !sameNameInClass.user.document)) {
        throw new ConflictException(
          `Já existe um aluno chamado "${formatPersonName(sameNameInClass.user.name)}" matriculado nesta turma. Informe um documento distinto caso sejam homônimos.`,
        );
      }

      try {
        student = await this.prisma.user.create({
          data: {
            name: cleanName,
            nickname: cleanNickname,
            document: cleanDocument,
            email: cleanEmail,
            passwordHash: '$2b$10$DefaultHashedPasswordForTeacherAddedStudents...',
            role: 'ALUNO',
          },
        });
      } catch (error: any) {
        if (error?.code === 'P2002') {
          throw new ConflictException(
            'Já existe um aluno cadastrado com este documento ou e-mail.',
          );
        }
        throw error;
      }
    }

    try {
      return await this.prisma.enrollment.create({
        data: {
          userId: student.id,
          classId: realClassId,
        },
        include: { user: true },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          `O aluno "${formatPersonName(student.name)}" já está matriculado nesta turma.`,
        );
      }
      throw error;
    }
  }

  // ⚡ REMOVER MATRÍCULA DO ALUNO (LIMPEZA TOTAL DO BANCO E DA SALA AO VIVO)
  async removeStudentEnrollment(enrollmentId: string) {
    let enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      select: { id: true, userId: true, classId: true },
    });

    if (!enrollment) {
      enrollment = await this.prisma.enrollment.findFirst({
        where: {
          OR: [
            { id: enrollmentId },
            { userId: enrollmentId },
          ],
        },
        select: { id: true, userId: true, classId: true },
      });
    }

    if (enrollment) {
      const { userId, classId } = enrollment;

      try {
        this.sessionGateway.removeStudentFromMemory(userId, classId);
      } catch (e) {}

      await this.prisma.enrollment.deleteMany({
        where: {
          userId,
          OR: [
            { classId },
            { class: { code: classId } },
          ],
        },
      });

      return { success: true, message: 'Matrícula removida com sucesso.' };
    }

    return { success: false, message: 'Matrícula não encontrada.' };
  }

  // =========================================================================
  // ⚡ MESCLAR / UNIFICAR ALUNOS DUPLICADOS EM UMA TURMA
  // =========================================================================
  async mergeStudentsInClass(
    classId: string,
    targetUserId: string,
    sourceUserId: string,
  ) {
    if (targetUserId === sourceUserId) {
      throw new BadRequestException('O aluno principal e o duplicado não podem ser a mesma pessoa.');
    }

    const targetClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      select: { id: true, code: true },
    });

    if (!targetClass) {
      throw new NotFoundException('Turma não encontrada para realização da mesclagem.');
    }

    const realClassId = targetClass.id;
    const realClassCode = targetClass.code;

    const [targetUser, sourceUser] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: targetUserId } }),
      this.prisma.user.findUnique({ where: { id: sourceUserId } }),
    ]);

    if (!targetUser || !sourceUser) {
      throw new NotFoundException('Um ou ambos os cadastros de alunos não foram localizados.');
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Migra ou resolve sobreposição no diário de presença (Attendance)
      const sourceAttendances = await tx.attendance.findMany({
        where: { classId: realClassId, userId: sourceUserId },
      });

      for (const att of sourceAttendances) {
        const targetRecord = await tx.attendance.findFirst({
          where: { classId: realClassId, userId: targetUserId, date: att.date },
        });

        if (!targetRecord) {
          await tx.attendance.update({
            where: { id: att.id },
            data: { userId: targetUserId },
          });
        } else {
          if (att.status === 'PRESENTE' && targetRecord.status !== 'PRESENTE') {
            await tx.attendance.update({
              where: { id: targetRecord.id },
              data: { status: 'PRESENTE' },
            });
          }
          await tx.attendance.delete({ where: { id: att.id } });
        }
      }

      // 2. Migra Submissões de Avaliações Formais (ExamSubmission)
      const sourceSubmissions = await tx.examSubmission.findMany({
        where: {
          userId: sourceUserId,
          OR: [{ classId: realClassId }, { classId: realClassCode }],
        },
      });

      for (const sub of sourceSubmissions) {
        const targetSubmission = await tx.examSubmission.findFirst({
          where: {
            userId: targetUserId,
            quizId: sub.quizId,
            OR: [{ classId: realClassId }, { classId: realClassCode }],
          },
        });

        if (!targetSubmission) {
          await tx.examSubmission.update({
            where: { id: sub.id },
            data: { userId: targetUserId, classId: realClassId },
          });
        } else {
          const subGrade = Number(sub.totalScore ?? 0);
          const targetGrade = Number(targetSubmission.totalScore ?? 0);

          if (subGrade > targetGrade) {
            await (tx as any).examAnswer?.deleteMany({ where: { submissionId: targetSubmission.id } }).catch(() => {});
            await tx.examSubmission.delete({ where: { id: targetSubmission.id } });
            await tx.examSubmission.update({
              where: { id: sub.id },
              data: { userId: targetUserId, classId: realClassId },
            });
          } else {
            await (tx as any).examAnswer?.deleteMany({ where: { submissionId: sub.id } }).catch(() => {});
            await tx.examSubmission.delete({ where: { id: sub.id } });
          }
        }
      }

      // 3. Migra respostas de quizzes interativos (QuizAnswer / Answer)
      await (tx as any).quizAnswer?.updateMany({
        where: { userId: sourceUserId },
        data: { userId: targetUserId },
      }).catch(() => {});

      await (tx as any).answer?.updateMany({
        where: { userId: sourceUserId },
        data: { userId: targetUserId },
      }).catch(() => {});

      // 4. Copia documento para o Aluno Principal caso esteja sem e padroniza o nome
      const sourceDoc = (sourceUser as any).document;
      const targetDoc = (targetUser as any).document;
      const formattedTargetName = formatPersonName(targetUser.name);

      const targetPatch: any = {};
      if (!targetDoc && sourceDoc) targetPatch.document = sourceDoc;
      if (formattedTargetName && formattedTargetName !== targetUser.name) {
        targetPatch.name = formattedTargetName;
      }

      if (Object.keys(targetPatch).length > 0) {
        await tx.user.update({
          where: { id: targetUserId },
          data: targetPatch,
        });
      }

      // 5. Remove a matrícula do aluno duplicado nesta turma
      await tx.enrollment.deleteMany({
        where: {
          userId: sourceUserId,
          OR: [{ classId: realClassId }, { class: { code: realClassId } }],
        },
      });

      // 6. Limpa a presença em memória ao vivo do socket
      try {
        this.sessionGateway.removeStudentFromMemory(sourceUserId, realClassId);
        if (realClassCode) {
          this.sessionGateway.removeStudentFromMemory(sourceUserId, realClassCode);
        }
      } catch (e) {}

      // 7. Se o usuário duplicado for temporário e sem outras matrículas, remove com segurança
      const otherEnrollmentsCount = await tx.enrollment.count({
        where: { userId: sourceUserId },
      });

      if (otherEnrollmentsCount === 0 && sourceUser.email?.includes('@aluno.myclasspluss.com')) {
        await tx.user.delete({ where: { id: sourceUserId } }).catch(() => {});
      }

      return {
        success: true,
        message: `Cadastros unificados com sucesso. Histórico pedagógico atribuído a ${formattedTargetName}.`,
      };
    });
  }

  // ⚡ Listar Disciplinas (formatadas e em ordem alfabética PT-BR)
  async listSubjects() {
    const subjects = await this.prisma.subject.findMany();
    const formatted = subjects.map((subj) => ({
      ...subj,
      name: formatAcademicTitle(subj.name),
    }));
    return sortAlphabeticallyPtBr(formatted, (s) => s.name);
  }

  // ⚡ QR CODE DE ACESSO À TURMA
  async getClassQrCode(classId: string, serverIp?: string) {
    const targetClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      include: { course: true },
    });

    if (!targetClass) {
      throw new NotFoundException('Turma não encontrada para geração do QR Code.');
    }

    const host =
      serverIp && serverIp.trim() !== '' && serverIp !== 'localhost'
        ? serverIp
        : '192.168.0.10';

    const pinCode = targetClass.code;

    const joinUrl = `http://${host}:5173/student/join?code=${encodeURIComponent(pinCode)}&classId=${targetClass.id}`;

    const qrCodeImage = await QRCode.toDataURL(joinUrl, {
      width: 400,
      margin: 2,
      color: {
        dark: '#020617',
        light: '#ffffff',
      },
    });

    return {
      classId: targetClass.id,
      classCode: pinCode,
      courseName: formatAcademicTitle(targetClass.course?.name || 'Curso Técnico'),
      joinUrl,
      qrCodeImage,
    };
  }

  // =========================================================================
  // ⚡ CÁLCULO DA NOTA CONSOLIDADA COM LEITURA DIRETA DE SUBMISSÕES (ESCALA 0 A 10)
  // =========================================================================
  async getClassPerformance(classId: string, subjectId?: string) {
    const classData = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      include: {
        course: true,
        modules: { include: { subject: true } },
        enrollments: {
          include: {
            user: true,
          },
        },
      },
    });

    if (!classData) {
      throw new NotFoundException('Turma não encontrada.');
    }

    let targetSubjectId = subjectId;
    if (!targetSubjectId && classData.modules.length > 0) {
      targetSubjectId = classData.modules[0].subjectId;
    }

    const currentSubject = classData.modules.find((m) => m.subjectId === targetSubjectId)?.subject || null;
    const subjectName = formatAcademicTitle(currentSubject?.name || 'Conhecimentos Gerais');

    const examSubmissions = await this.prisma.examSubmission.findMany({
      where: {
        OR: [
          { classId: classData.id },
          { classId: classData.code },
        ],
      },
      include: {
        quiz: {
          include: { questions: true, subject: true },
        },
        user: true,
      },
      orderBy: { submittedAt: 'desc' },
    });

    const allUsersMap = new Map<string, any>();

    classData.enrollments.forEach((e) => {
      if (e.user) {
        allUsersMap.set(e.user.id, e.user);
      }
    });

    examSubmissions.forEach((sub) => {
      if (sub.user && !allUsersMap.has(sub.userId)) {
        allUsersMap.set(sub.userId, sub.user);
      }
    });

    const studentsList = Array.from(allUsersMap.values());

    const studentsReport = studentsList.map((student, index) => {
      const studentName = student?.name
        ? formatPersonName(student.name)
        : student?.email || `Aluno #${index + 1}`;

      const studentSubs = examSubmissions.filter(
        (s: any) =>
          s.userId === student.id ||
          s.user?.id === student.id ||
          (student.email && s.user?.email?.toLowerCase() === student.email?.toLowerCase()) ||
          (student.name && s.user?.name?.trim().toLowerCase() === student.name?.trim().toLowerCase()),
      );

      let sumActivityGrades = 0;
      const quizzesCompleted: any[] = [];
      const examsCompleted: any[] = [];
      const practicesCompleted: any[] = [];

      studentSubs.forEach((sub: any) => {
        const correct = Number(sub.totalCorrect ?? 0);
        const totalQ = Number(sub.totalQuestions ?? 1) || 1;

        let grade = 0.0;
        if (sub.totalScore !== undefined && sub.totalScore !== null) {
          grade = Number(Number(sub.totalScore).toFixed(1));
        } else {
          grade = correct === totalQ ? 10.0 : Number(((correct / totalQ) * 10.0).toFixed(1));
        }
        grade = Math.max(0.0, Math.min(10.0, grade));

        sumActivityGrades += grade;

        const actItem = {
          id: sub.id,
          quizId: sub.quizId,
          title: sub.quiz?.title || 'Avaliação / Atividade',
          type: sub.quiz?.type || 'AVALIACAO',
          scoreOrGrade: grade.toFixed(1),
          date: new Date(sub.submittedAt).toLocaleDateString('pt-BR'),
          isApproved: grade >= 7.0,
          statusLabel: grade >= 7.0 ? 'Concluída com Sucesso' : 'Abaixo da Média',
        };

        const qType = String(sub.quiz?.type || '').toUpperCase();
        if (qType === 'AVALIACAO' || qType === 'AVALIAÇAO') {
          examsCompleted.push(actItem);
        } else if (qType === 'ATIVIDADE') {
          practicesCompleted.push(actItem);
        } else {
          quizzesCompleted.push({
            ...actItem,
            scoreOrGrade: `${Math.round(grade * 100)} pts (${grade.toFixed(1)})`,
          });
        }
      });

      const totalActivitiesCount = examsCompleted.length + quizzesCompleted.length + practicesCompleted.length;

      const finalGrade =
        totalActivitiesCount > 0
          ? Number((sumActivityGrades / totalActivitiesCount).toFixed(1))
          : 0.0;

      const isApproved = finalGrade >= 7.0;

      return {
        rank: index + 1,
        userId: student.id,
        userName: studentName,
        name: studentName,
        document: student.document || undefined,
        email: student.email,
        totalGrade: finalGrade,
        isApproved,
        attendancePercentage: 100,
        totalPresences: 20,
        totalAbsences: 0,
        accuracyRate: 100,
        quizzesCompleted,
        examsCompleted,
        practicesCompleted,
      };
    });

    // Ordena por maior nota; em caso de empate, desempata em ordem alfabética PT-BR
    studentsReport.sort((a, b) => {
      if (b.totalGrade !== a.totalGrade) {
        return b.totalGrade - a.totalGrade;
      }
      return ptBrCollator.compare(a.name, b.name);
    });
    studentsReport.forEach((s, idx) => (s.rank = idx + 1));

    const totalStudents = studentsReport.length;
    const approvedCount = studentsReport.filter((s) => s.isApproved).length;
    const classAverage =
      totalStudents > 0
        ? Number((studentsReport.reduce((acc, s) => acc + s.totalGrade, 0) / totalStudents).toFixed(1))
        : 0.0;

    const totalQuizzesCount = studentsReport.reduce((acc, s) => acc + s.quizzesCompleted.length, 0);
    const totalExamsCount = studentsReport.reduce((acc, s) => acc + s.examsCompleted.length, 0);
    const totalPracticesCount = studentsReport.reduce((acc, s) => acc + s.practicesCompleted.length, 0);

    return {
      classInfo: {
        code: classData.code,
        courseName: formatAcademicTitle(classData.course?.name || 'Aprendendo em Casa'),
        subjectName,
      },
      activityCounts: {
        totalActivities: totalQuizzesCount + totalExamsCount + totalPracticesCount,
        quizzesCount: totalQuizzesCount,
        examsCount: totalExamsCount,
        practicesCount: totalPracticesCount,
      },
      summary: {
        enrolledCount: totalStudents,
        classAverage,
        approvedCount,
        failedCount: totalStudents - approvedCount,
      },
      students: studentsReport,
    };
  }

  // ⚡ BOLETIM E RELATÓRIO FORMATIVO INDIVIDUAL DO ALUNO
  async getStudentReport(userId: string) {
    if (!userId || userId.trim() === '' || userId === 'undefined' || userId === 'null') {
      return { student: null, subjects: [], totalSubmissions: 0 };
    }

    const cleanInput = userId.trim();
    const cleanDoc = this.normalizeDocument(cleanInput);

    const userRecords = await (this.prisma.user as any).findMany({
      where: {
        OR: [
          { id: cleanInput },
          ...(cleanDoc ? [{ document: { equals: cleanDoc, mode: 'insensitive' } }] : []),
          { email: { equals: cleanInput, mode: 'insensitive' } },
          ...(cleanDoc ? [{ email: { startsWith: cleanDoc.toLowerCase() } }] : []),
          { name: { equals: cleanInput, mode: 'insensitive' } },
        ],
      },
    });

    const userRecord = userRecords[0] || null;
    const targetUserIds =
      userRecords.length > 0 ? userRecords.map((u: any) => u.id) : [cleanInput];

    const submissions = await this.prisma.examSubmission.findMany({
      where: {
        userId: { in: targetUserIds },
      },
      include: {
        quiz: {
          include: {
            subject: true,
            questions: {
              include: { options: true },
              orderBy: { order: 'asc' },
            },
          },
        },
        class: {
          include: { course: true },
        },
        answers: {
          include: { question: true },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    const subjectsMap = new Map<
      string,
      {
        subjectId: string;
        subjectName: string;
        courseName: string;
        exams: any[];
        quizzes: any[];
        practices: any[];
        totalGradeSum: number;
      }
    >();

    submissions.forEach((sub: any) => {
      const subjectId = sub.quiz?.subjectId || sub.quiz?.subject?.id || 'geral';
      const subjectName = formatAcademicTitle(sub.quiz?.subject?.name || 'Conhecimentos Gerais');
      const courseName = formatAcademicTitle(sub.class?.course?.name || 'Treinamento Técnico');

      if (!subjectsMap.has(subjectId)) {
        subjectsMap.set(subjectId, {
          subjectId,
          subjectName,
          courseName,
          exams: [],
          quizzes: [],
          practices: [],
          totalGradeSum: 0,
        });
      }

      const group = subjectsMap.get(subjectId)!;
      const grade = Number(Number(sub.totalScore ?? 0).toFixed(1));
      group.totalGradeSum += grade;

      const qType = String(sub.quiz?.type || '').toUpperCase();
      const activityItem = {
        submissionId: sub.id,
        quizId: sub.quizId,
        title: sub.quiz?.title || 'Avaliação / Atividade',
        type: qType || 'AVALIACAO',
        score: grade,
        totalCorrect: sub.totalCorrect,
        totalQuestions: sub.totalQuestions,
        isApproved: grade >= 7.0,
        timeSpentSeconds: sub.timeSpentSeconds,
        submittedAt: sub.submittedAt,
        answers: sub.answers?.map((ans: any) => ({
          questionTitle: ans.question?.title,
          studentAnswer: ans.studentAnswer,
          isCorrect: ans.isCorrect,
          pointsAwarded: ans.pointsAwarded,
          justification: ans.question?.justification,
        })),
      };

      if (qType.includes('AVALIA')) {
        group.exams.push(activityItem);
      } else if (qType.includes('ATIVIDADE') || qType.includes('PRAT')) {
        group.practices.push(activityItem);
      } else {
        group.quizzes.push(activityItem);
      }
    });

    const subjectsReport = sortAlphabeticallyPtBr(
      Array.from(subjectsMap.values()).map((subj) => {
        const totalActivities = subj.exams.length + subj.quizzes.length + subj.practices.length;
        const finalSubjectGrade =
          totalActivities > 0 ? Number((subj.totalGradeSum / totalActivities).toFixed(1)) : 0.0;

        return {
          subjectId: subj.subjectId,
          subjectName: subj.subjectName,
          courseName: subj.courseName,
          totalActivities,
          totalExams: subj.exams.length,
          totalQuizzes: subj.quizzes.length,
          totalPractices: subj.practices.length,
          finalGrade: finalSubjectGrade,
          isApproved: finalSubjectGrade >= 7.0,
          exams: subj.exams,
          quizzes: subj.quizzes,
          practices: subj.practices,
        };
      }),
      (s) => s.subjectName,
    );

    const formattedStudent = userRecord
      ? {
          ...userRecord,
          name: formatPersonName(userRecord.name),
          nickname: userRecord.nickname ? formatPersonName(userRecord.nickname) : null,
        }
      : { name: formatPersonName(cleanInput), document: cleanDoc };

    return {
      student: formattedStudent,
      subjects: subjectsReport,
      totalSubmissions: submissions.length,
    };
  }

  async generateQrCode(classId: string, serverIp?: string) {
    return this.getClassQrCode(classId, serverIp);
  }

  // ⚡ ENTRADA POR CÓDIGO DA TURMA (formata nome/apelido, normaliza dados e evita duplicação)
  async joinClassByCode(
    classCode: string,
    name: string,
    email?: string,
    document?: string,
    nickname?: string,
  ) {
    const classEntity = await this.prisma.class.findFirst({
      where: { code: String(classCode || '').trim() },
    });

    if (!classEntity) {
      throw new NotFoundException(
        'Turma não encontrada com este código. Verifique e tente novamente.',
      );
    }

    const cleanName = this.normalizePersonName(name);
    const cleanNickname = this.normalizePersonName(nickname) || cleanName.split(' ')[0];
    const cleanEmail = this.normalizeEmail(email);
    const cleanDocument = this.normalizeDocument(document);

    if (!cleanName) {
      throw new BadRequestException('Informe seu nome completo.');
    }

    const [userByDoc, userByEmail] = await Promise.all([
      cleanDocument
        ? this.prisma.user.findFirst({
            where: { document: { equals: cleanDocument, mode: 'insensitive' } },
          })
        : Promise.resolve(null),
      cleanEmail
        ? this.prisma.user.findFirst({
            where: { email: { equals: cleanEmail, mode: 'insensitive' } },
          })
        : Promise.resolve(null),
    ]);

    if (userByDoc && userByEmail && userByDoc.id !== userByEmail.id) {
      throw new ConflictException(
        `Conflito de cadastro: o documento pertence a "${formatPersonName(userByDoc.name)}" e o e-mail pertence a "${formatPersonName(userByEmail.name)}".`,
      );
    }

    let user = userByDoc || userByEmail;

    if (!user && !cleanDocument && !cleanEmail) {
      const enrolledSameName = await this.prisma.enrollment.findFirst({
        where: {
          classId: classEntity.id,
          user: {
            name: { equals: cleanName, mode: 'insensitive' },
          },
        },
        include: { user: true },
      });
      if (enrolledSameName?.user) {
        user = enrolledSameName.user;
      }
    }

    if (!user) {
      try {
        user = await this.prisma.user.create({
          data: {
            name: cleanName,
            nickname: cleanNickname,
            email: cleanEmail,
            document: cleanDocument,
            role: 'ALUNO',
            passwordHash: '$2b$10$TemporaryPasswordHashToAutoRegisterStudentSafely',
          },
        });
      } catch (error: any) {
        if (error?.code === 'P2002') {
          throw new ConflictException(
            'Já existe um cadastro com este documento ou e-mail.',
          );
        }
        throw error;
      }
    } else {
      const patch: any = {};
      const formattedExistingName = formatPersonName(user.name);
      if (formattedExistingName && formattedExistingName !== user.name) {
        patch.name = formattedExistingName;
      }
      if (!user.document && cleanDocument) patch.document = cleanDocument;
      if (!user.nickname && cleanNickname) patch.nickname = cleanNickname;
      if (!user.email && cleanEmail) patch.email = cleanEmail;

      if (Object.keys(patch).length > 0) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: patch,
        });
      }
    }

    const existingEnrollment = await this.prisma.enrollment.findUnique({
      where: {
        userId_classId: {
          classId: classEntity.id,
          userId: user.id,
        },
      },
    });

    if (existingEnrollment) {
      return {
        success: true,
        message: 'Você já está matriculado nesta turma!',
        classId: classEntity.id,
        userId: user.id,
      };
    }

    const enrollment = await this.prisma.enrollment.create({
      data: {
        classId: classEntity.id,
        userId: user.id,
      },
    });

    return {
      success: true,
      message: 'Matrícula realizada com sucesso!',
      classId: classEntity.id,
      userId: user.id,
      enrollmentId: enrollment.id,
    };
  }

  // =========================================================================
  // ⚡ SUBMISSÃO DA AVALIAÇÃO FORMAL COM CORREÇÃO DE TODAS AS 7 MODALIDADES
  // =========================================================================
  async submitFormalExam(body: {
    quizId: string;
    userId: string;
    classId?: string | null;
    timeSpentSeconds?: number;
    answers: {
      questionId: string;
      answerValue: any;
    }[];
  }) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: body.quizId },
      include: {
        questions: {
          include: { options: true },
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!quiz) {
      throw new NotFoundException('Avaliação não encontrada.');
    }

    const cleanDoc = this.normalizeDocument(body.userId);

    // 1. Identifica o usuário
    let userRecord = await (this.prisma.user as any).findFirst({
      where: {
        OR: [
          { id: body.userId },
          { document: body.userId },
          ...(cleanDoc ? [{ document: { equals: cleanDoc, mode: 'insensitive' } }] : []),
          { email: `${body.userId}@aluno.myclasspluss.com` },
        ],
      },
    });

    if (!userRecord) {
      userRecord = await (this.prisma.user as any).create({
        data: {
          name: 'Aluno Avaliado',
          email: `${body.userId || Date.now()}@aluno.myclasspluss.com`,
          passwordHash: '$2b$10$AutoRegisteredStudentDefaultPasswordHash...',
          role: 'ALUNO',
        },
      });
    }
    const targetUserId = userRecord.id;

    // 2. Valida turma se informada
    let validClassId: string | null = null;
    if (body.classId && typeof body.classId === 'string' && body.classId.trim() !== '') {
      const classExists = await this.prisma.class.findFirst({
        where: {
          OR: [
            { id: body.classId.trim() },
            { code: body.classId.trim() },
          ],
        },
      });
      if (classExists) validClassId = classExists.id;
    }

    if (validClassId) {
      await this.prisma.enrollment
        .upsert({
          where: {
            userId_classId: {
              userId: targetUserId,
              classId: validClassId,
            },
          },
          create: {
            userId: targetUserId,
            classId: validClassId,
          },
          update: {},
        })
        .catch(() => {});
    }

    // ⚡ 3. TRAVA DE TENTATIVA ÚNICA
    const existingSubmission = await this.prisma.examSubmission.findFirst({
      where: {
        quizId: body.quizId,
        userId: targetUserId,
      },
    });

    if (existingSubmission) {
      throw new BadRequestException(
        'Esta avaliação já foi entregue anteriormente e não pode ser refeita.',
      );
    }

    // ⚡ 4. PONTUAÇÃO UNIFORME: CADA QUESTÃO VALE EXATAMENTE (10.0 / totalQuestions)
    const totalQuestions = quiz.questions.length;
    const valuePerQuestion = totalQuestions > 0 ? Number((10.0 / totalQuestions).toFixed(2)) : 1.0;
    let correctCount = 0;

    const evaluatedAnswers = quiz.questions.map((q) => {
      const studentAns = body.answers?.find((a) => a.questionId === q.id);
      const rawValue = studentAns?.answerValue;

      let isCorrect = false;
      const isBlank =
        rawValue === undefined ||
        rawValue === null ||
        rawValue === '' ||
        (Array.isArray(rawValue) && rawValue.length === 0) ||
        (typeof rawValue === 'object' && Object.keys(rawValue).length === 0);

      const qTypeStr = String(q.type as any);

      if (!isBlank) {
        if (qTypeStr === 'TRUE_FALSE' || qTypeStr === 'MULTIPLE_CHOICE') {
          const matchedById = q.options.find((opt) => opt.id === String(rawValue));
          if (matchedById) {
            isCorrect = Boolean(matchedById.isCorrect);
          } else {
            const numericIdx = Number(rawValue);
            if (!isNaN(numericIdx) && q.options[numericIdx]) {
              isCorrect = Boolean(q.options[numericIdx].isCorrect);
            } else {
              const matchedByText = q.options.find(
                (opt) => opt.text.trim().toLowerCase() === String(rawValue).trim().toLowerCase(),
              );
              if (matchedByText) {
                isCorrect = Boolean(matchedByText.isCorrect);
              }
            }
          }
        } else if (qTypeStr === 'MULTI_SELECT') {
          const targetCorrectIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
          const targetCorrectTexts = q.options
            .filter((o) => o.isCorrect)
            .map((o) => o.text.trim().toLowerCase());
          const studentSelections: string[] = Array.isArray(rawValue)
            ? rawValue.map((v: any) => String(v).trim().toLowerCase())
            : [String(rawValue).trim().toLowerCase()];

          const allExpectedChosen = targetCorrectIds.every(
            (id, idx) =>
              studentSelections.includes(id.toLowerCase()) ||
              studentSelections.includes(targetCorrectTexts[idx]),
          );
          const noIncorrectChosen = studentSelections.every((sel) => {
            return (
              targetCorrectIds.some((id) => id.toLowerCase() === sel) ||
              targetCorrectTexts.includes(sel)
            );
          });

          isCorrect = allExpectedChosen && noIncorrectChosen && targetCorrectIds.length > 0;
        } else if (qTypeStr === 'MATCHING') {
          let expectedPairs: any[] = [];
          try {
            expectedPairs = Array.isArray((q as any).matchingPairs)
              ? (q as any).matchingPairs
              : JSON.parse((q as any).matchingPairs || '[]');
          } catch (e) {
            expectedPairs = [];
          }

          if (expectedPairs.length > 0 && typeof rawValue === 'object') {
            const studentMap = rawValue as { [leftId: string]: string };
            const correctPairsCount = Object.entries(studentMap).filter(
              ([leftId, rightId]) => leftId === rightId,
            ).length;
            isCorrect = correctPairsCount === expectedPairs.length;
          }
        } else if (qTypeStr === 'FAST_ANSWER') {
          const cleanAnswer = String(rawValue).trim().toLowerCase();
          const validKeywords = q.options.map((opt) => opt.text.trim().toLowerCase());
          isCorrect = validKeywords.includes(cleanAnswer);
        } else if (qTypeStr === 'SLIDER') {
          try {
            const conf =
              typeof q.sliderConfig === 'string' ? JSON.parse(q.sliderConfig) : q.sliderConfig;
            const target = Number(conf?.target ?? 50);
            const tolerance = Number(conf?.tolerance ?? 0);
            const studentVal = Number(rawValue);
            isCorrect = studentVal >= target - tolerance && studentVal <= target + tolerance;
          } catch (e) {
            isCorrect = false;
          }
        } else if (qTypeStr === 'PUZZLE') {
          const correctOrderTexts = [...q.options]
            .sort((a, b) => (a.correctOrder ?? 0) - (b.correctOrder ?? 0))
            .map((opt) => opt.text.trim().toLowerCase());
          const studentOrderTexts = Array.isArray(rawValue)
            ? rawValue.map((item: any) =>
                (typeof item === 'string' ? item : item.text || '').trim().toLowerCase(),
              )
            : [];
          isCorrect =
            correctOrderTexts.length > 0 &&
            correctOrderTexts.every((txt, idx) => txt === studentOrderTexts[idx]);
        }
      }

      if (isCorrect) correctCount += 1;

      const stringifiedAnswer = isBlank
        ? 'Em branco'
        : typeof rawValue === 'object'
        ? JSON.stringify(rawValue)
        : String(rawValue);

      return {
        questionId: q.id,
        title: q.title,
        type: q.type,
        weight: valuePerQuestion,
        justification: q.justification || '',
        isCorrect,
        studentAnswer: stringifiedAnswer,
        pointsAwarded: isCorrect ? valuePerQuestion : 0,
      };
    });

    // ⚡ 5. NOTA DA ATIVIDADE: 100% de acertos = 10.0 exato
    let finalGrade = 0.0;
    if (totalQuestions > 0) {
      if (correctCount === totalQuestions) {
        finalGrade = 10.0;
      } else {
        finalGrade = Number(((correctCount / totalQuestions) * 10.0).toFixed(1));
      }
    }
    finalGrade = Math.max(0.0, Math.min(10.0, finalGrade));
    const isApproved = finalGrade >= 7.0;

    // 6. Salva a submissão no banco de dados
    const submissionData: any = {
      quizId: body.quizId,
      userId: targetUserId,
      totalScore: finalGrade,
      totalCorrect: correctCount,
      totalQuestions,
      isApproved,
      timeSpentSeconds: Number(body.timeSpentSeconds) || 0,
      answers: {
        create: evaluatedAnswers.map((ea) => ({
          questionId: ea.questionId,
          studentAnswer: ea.studentAnswer,
          isCorrect: ea.isCorrect,
          pointsAwarded: ea.pointsAwarded,
        })),
      },
    };

    if (validClassId) submissionData.classId = validClassId;

    const submission = await (this.prisma.examSubmission as any).create({
      data: submissionData,
    });

    // ⚡ 7. Notificação ao vivo via WebSocket
    try {
      const roomToNotify = validClassId || body.classId || 'all';
      const formattedUserName = this.formatDisplayPersonName(userRecord.name, 'Aluno Avaliado');
      const livePayload = {
        quizId: body.quizId,
        classId: validClassId,
        userId: targetUserId,
        userName: formattedUserName,
        nickname: formatPersonName(userRecord.nickname) || formattedUserName,
        document: userRecord.document,
        totalScore: finalGrade,
        totalCorrect: correctCount,
        totalQuestions,
        isApproved,
        timeSpentSeconds: Number(body.timeSpentSeconds) || 0,
        submittedAt: submission.submittedAt || new Date(),
      };

      this.sessionGateway.server.to(roomToNotify).emit('exam_submitted_live', livePayload);
      this.sessionGateway.server.to(`room_${roomToNotify}`).emit('exam_submitted_live', livePayload);
      this.sessionGateway.server.emit('exam_submitted_live', livePayload);
    } catch (e) {}

    return {
      submissionId: submission.id,
      finalGrade,
      isApproved,
      totalCorrect: correctCount,
      totalQuestions,
      evaluatedAnswers,
    };
  }

  async getExamDossier(quizId: string, classId: string) {
    const classEnrollments = await this.prisma.enrollment.findMany({
      where: { classId },
      select: { userId: true },
    });
    const enrolledStudentIds = new Set(classEnrollments.map((e) => e.userId));

    const submissions = await this.prisma.examSubmission.findMany({
      where: { quizId, classId },
      include: {
        user: true,
        answers: {
          include: { question: true },
          orderBy: { question: { order: 'asc' } },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    const uniqueUserSubmissions = new Map<string, (typeof submissions)[0]>();
    for (const sub of submissions) {
      if (enrolledStudentIds.has(sub.userId) && !uniqueUserSubmissions.has(sub.userId)) {
        uniqueUserSubmissions.set(sub.userId, sub);
      }
    }

    const uniqueList = Array.from(uniqueUserSubmissions.values());
    uniqueList.sort((a, b) => {
      if (b.totalScore !== a.totalScore) {
        return b.totalScore - a.totalScore;
      }
      return ptBrCollator.compare(
        this.formatDisplayPersonName(a.user?.name),
        this.formatDisplayPersonName(b.user?.name),
      );
    });

    return uniqueList.map((sub, index) => {
      const answersMatrix: { [key: number]: boolean } = {};
      sub.answers.forEach((ans, aIdx) => {
        answersMatrix[aIdx] = ans.isCorrect;
      });

      return {
        rank: index + 1,
        userId: sub.userId,
        userName: this.formatDisplayPersonName(sub.user?.name),
        score: Math.round(Number(sub.totalScore ?? 0) * 100),
        totalGrade: Number(Number(sub.totalScore ?? 0).toFixed(1)),
        isApproved: sub.isApproved,
        totalCorrect: sub.totalCorrect,
        totalQuestions: sub.totalQuestions,
        answersMatrix,
      };
    });
  }

  // ⚡ CONSOLIDAÇÃO DA MATRIZ DE CALOR POR QUESTÃO
  async getEvaluationDossier(quizId: string, classId: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: { questions: { orderBy: { order: 'asc' } } },
    });

    const submissions = await this.prisma.examSubmission.findMany({
      where: { quizId, classId },
      include: { answers: true, user: true },
    });

    const totalStudents = submissions.length;

    const questionsHeatmap = (quiz?.questions || []).map((q, idx) => {
      const answersForThisQuestion = submissions.flatMap((s) =>
        s.answers.filter((a) => a.questionId === q.id),
      );

      const totalAnswers = answersForThisQuestion.length;
      const totalCorrect = answersForThisQuestion.filter((a) => a.isCorrect).length;
      const accuracyRate = totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : 0;

      let difficultyLevel: 'EASY' | 'MEDIUM' | 'HARD' = 'EASY';
      let diagnosis = 'Conteúdo plenamente assimilado pela turma.';

      if (accuracyRate < 50) {
        difficultyLevel = 'HARD';
        diagnosis = 'Ponto Crítico: Exige revisão imediata de conteúdo pelo instrutor.';
      } else if (accuracyRate <= 74) {
        difficultyLevel = 'MEDIUM';
        diagnosis = 'Ponto de Atenção: Assimilação moderada; recomendado reforço conceitual.';
      }

      return {
        questionNumber: idx + 1,
        questionId: q.id,
        title: q.title,
        type: q.type,
        totalAnswers,
        totalCorrect,
        accuracyRate,
        difficultyLevel,
        diagnosis,
      };
    });

    const leaderboard = submissions
      .map((s) => ({
        userId: s.userId,
        userName: this.formatDisplayPersonName(s.user?.name),
        score: Number(Number(s.totalScore ?? 0).toFixed(1)),
        totalCorrect: s.totalCorrect,
        isApproved: s.isApproved,
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return ptBrCollator.compare(a.userName, b.userName);
      });

    return {
      quizTitle: quiz?.title,
      totalStudents,
      leaderboard,
      questionsHeatmap,
    };
  }

  // ⚡ CONSULTA DO BOLETIM RESILIENTE
  async getStudentGrades(userIdentifier: string) {
    if (!userIdentifier) return [];

    const cleanDoc = this.normalizeDocument(userIdentifier);
    const matchedUsers = await (this.prisma.user as any).findMany({
      where: {
        OR: [
          { id: userIdentifier },
          ...(cleanDoc ? [{ document: { equals: cleanDoc, mode: 'insensitive' } }] : []),
          { email: `${userIdentifier}@aluno.myclasspluss.com` },
        ],
      },
      select: { id: true },
    });

    const userIds = matchedUsers.length > 0 ? matchedUsers.map((u: any) => u.id) : [userIdentifier];

    const submissions = await this.prisma.examSubmission.findMany({
      where: {
        userId: { in: userIds },
      },
      include: {
        quiz: {
          include: { subject: true },
        },
        class: {
          include: { course: true },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    return submissions.map((sub: any) => ({
      id: sub.id,
      quizTitle: sub.quiz?.title || 'Avaliação Oficial',
      subjectName: formatAcademicTitle(sub.quiz?.subject?.name || 'Conhecimentos Gerais'),
      courseName: formatAcademicTitle(sub.class?.course?.name || 'Treinamento Técnico'),
      classCode: sub.class?.code || 'Avulsa / Sessão Aberta',
      date: new Date(sub.submittedAt).toLocaleDateString('pt-BR'),
      totalCorrect: Number(sub.totalCorrect ?? 0),
      totalQuestions: Number(sub.totalQuestions ?? 0),
      speedScore: Math.round(Number(sub.totalScore ?? 0) * 100),
      finalGrade: Number(Number(sub.totalScore ?? 0).toFixed(1)),
      isApproved: Boolean(sub.isApproved),
    }));
  }

  // ⚡ SALVAR OU ATUALIZAR A CHAMADA DIÁRIA DA TURMA
  async saveAttendance(
    classId: string,
    date: string,
    records: { userId: string; status: 'PRESENTE' | 'FALTA' | 'JUSTIFICADO' }[],
  ) {
    const attendanceDate = new Date(date);

    const operations = records.map((record) =>
      this.prisma.attendance.upsert({
        where: {
          classId_userId_date: {
            classId,
            userId: record.userId,
            date: attendanceDate,
          },
        },
        update: {
          status: record.status,
        },
        create: {
          classId,
          userId: record.userId,
          date: attendanceDate,
          status: record.status,
        },
      }),
    );

    await this.prisma.$transaction(operations);
    return { success: true, message: 'Chamada salva com sucesso!' };
  }

  // ⚡ LISTAR CHAMADA DE UMA TURMA EM DATA ESPECÍFICA (em ordem alfabética PT-BR)
  async getAttendance(classId: string, date: string) {
    const classDate = new Date(date);
    classDate.setHours(0, 0, 0, 0);

    const records = await this.prisma.attendance.findMany({
      where: {
        classId,
        date: classDate,
      },
      include: {
        user: true,
      },
    });

    const formatted = records.map((rec) => ({
      ...rec,
      user: rec.user
        ? {
            ...rec.user,
            name: formatPersonName(rec.user.name),
            nickname: rec.user.nickname ? formatPersonName(rec.user.nickname) : null,
          }
        : rec.user,
    }));

    return sortAlphabeticallyPtBr(formatted, (r) => r.user?.name);
  }

  async getClassAttendanceByDate(classId: string, date: string) {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    return this.prisma.attendance.findMany({
      where: {
        classId,
        date: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });
  }

  async getSessionHistory() {
    const submissions = await this.prisma.examSubmission.findMany({
      include: {
        quiz: {
          include: { subject: true },
        },
        class: {
          include: { course: true },
        },
        user: true,
        answers: {
          include: { question: true },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    const sessionsMap: { [key: string]: any } = {};

    submissions.forEach((sub) => {
      const key = `${sub.quizId}_${sub.classId}`;
      if (!sessionsMap[key]) {
        sessionsMap[key] = {
          id: key,
          startedAt: sub.submittedAt,
          quiz: {
            id: sub.quizId,
            title: sub.quiz?.title || 'Avaliação / Atividade',
            type: sub.quiz?.type || 'AVALIACAO',
            subject: {
              name: formatAcademicTitle(sub.quiz?.subject?.name || 'Geral'),
            },
          },
          class: {
            id: sub.classId,
            code:
              sub.class?.code ||
              (sub.classId ? sub.classId.substring(0, 8).toUpperCase() : 'AVULSO'),
          },
          answers: [],
        };
      }

      const scoreNum = Number(Number(sub.totalScore ?? 0).toFixed(1));

      sessionsMap[key].answers.push({
        userId: sub.userId,
        userName: this.formatDisplayPersonName(sub.user?.name),
        isCorrect: sub.isApproved,
        scoreEarned: scoreNum,
        finalGrade: scoreNum,
        timeSpentSeconds: sub.timeSpentSeconds,
        question: sub.answers?.[0]?.question || null,
      });
    });

    return Object.values(sessionsMap).map((session) => ({
      ...session,
      answers: sortAlphabeticallyPtBr(session.answers, (a: any) => a.userName),
    }));
  }

  async getStudentPortalSummary(userId: string) {
    const grades = await this.getStudentGrades(userId);

    const attendances = await this.prisma.attendance.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
    });

    const totalDays = attendances.length || 1;
    const presentCount = attendances.filter(
      (a) => a.status === 'PRESENTE' || a.status === 'JUSTIFICADO',
    ).length;
    const attendancePercentage = Number(((presentCount / totalDays) * 100).toFixed(1));

    return {
      grades,
      attendance: {
        totalDays: attendances.length,
        presentCount,
        absentCount: attendances.filter((a) => a.status === 'FALTA').length,
        percentage: attendances.length > 0 ? attendancePercentage : 100,
        history: attendances.slice(0, 10),
      },
    };
  }

  // ⚡ RELATÓRIO CONSOLIDADO DE FREQUÊNCIA DA TURMA (em ordem alfabética PT-BR)
  async getConsolidatedAttendanceReport(classId: string) {
    const classData = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      include: {
        course: true,
        enrollments: {
          include: { user: true },
        },
      },
    });

    if (!classData) {
      throw new NotFoundException('Turma não encontrada.');
    }

    const allAttendances = await this.prisma.attendance.findMany({
      where: { classId: classData.id },
    });

    const uniqueClassDays = new Set(
      allAttendances.map((a) => new Date(a.date).toISOString().split('T')[0]),
    ).size;

    const totalDays = uniqueClassDays > 0 ? uniqueClassDays : 1;

    const reportMap = new Map();

    classData.enrollments.forEach((enrollment) => {
      const student = enrollment.user;
      const displayName = student.name ? formatPersonName(student.name) : student.email || 'Aluno';

      reportMap.set(student.id, {
        studentId: student.id,
        studentName: displayName,
        email: student.email,
        totalClasses: totalDays,
        presentCount: 0,
        absentCount: 0,
        justifiedCount: 0,
      });
    });

    allAttendances.forEach((att) => {
      const studentRecord = reportMap.get(att.userId);
      if (studentRecord) {
        if (att.status === 'PRESENTE') {
          studentRecord.presentCount += 1;
        } else if (att.status === 'JUSTIFICADO') {
          studentRecord.justifiedCount += 1;
          studentRecord.presentCount += 1;
        } else {
          studentRecord.absentCount += 1;
        }
      }
    });

    const consolidatedList = sortAlphabeticallyPtBr(
      Array.from(reportMap.values()).map((item) => {
        const percentage = Number(((item.presentCount / totalDays) * 100).toFixed(1));
        return {
          ...item,
          percentage,
          isAtRisk: percentage < 75.0,
        };
      }),
      (item) => item.studentName,
    );

    return {
      classId: classData.id,
      className: classData.code,
      courseName: formatAcademicTitle(classData.course?.name || 'Treinamento Técnico'),
      totalRegisteredDays: uniqueClassDays,
      report: consolidatedList,
    };
  }

  async deleteQuizSession(id: string) {
    try {
      if (id.includes('_')) {
        const [quizId, classId] = id.split('_');
        await this.prisma.examSubmission.deleteMany({
          where: { quizId, classId },
        });
        return { success: true, message: 'Sessão e registros removidos com sucesso.' };
      }

      return await this.prisma.quizSession.delete({
        where: { id },
      });
    } catch (error) {
      return { success: true, message: 'Registro removido com sucesso.' };
    }
  }

  // ⚡ LISTAR QUESTÕES DO BANCO PESSOAL DO PROFESSOR (favoritas primeiro, depois ordem alfabética PT-BR)
  async listPersonalQuestions(
    teacherId: string,
    search?: string,
    tag?: string,
    onlyFavorites?: boolean,
  ) {
    const where: any = { teacherId };

    if (onlyFavorites) {
      where.isFavorite = true;
    }

    if (tag) {
      where.tags = { has: tag.toLowerCase() };
    }

    if (search) {
      where.title = { contains: search, mode: 'insensitive' };
    }

    const questions = await this.prisma.personalQuestion.findMany({ where });

    return [...questions].sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) {
        return a.isFavorite ? -1 : 1;
      }
      return ptBrCollator.compare(a.title, b.title);
    });
  }

  // ⚡ SALVAR NOVA QUESTÃO NO ACERVO PESSOAL (COM SUPORTE A MATCHING E MULTI_SELECT)
  async createPersonalQuestion(teacherId: string, data: any) {
    const cleanTags = (data.tags || [])
      .map((t: string) => t.trim().toLowerCase())
      .filter((t: string) => t.length > 0);

    return this.prisma.personalQuestion.create({
      data: {
        teacherId,
        title: String(data.title || '').trim(),
        imageUrl: data.imageUrl || null,
        type: data.type || 'MULTIPLE_CHOICE',
        weight: Number(data.weight) || 2.5,
        justification: data.justification || '',
        tags: cleanTags,
        isFavorite: Boolean(data.isFavorite),
        options: data.options || [],
        sliderConfig: data.sliderConfig || null,
        matchingPairs: data.matchingPairs || null,
      },
    });
  }

  // ⚡ ALTERNAR FAVORITO
  async toggleFavoriteQuestion(id: string, teacherId: string) {
    const question = await this.prisma.personalQuestion.findFirst({
      where: { id, teacherId },
    });

    if (!question) throw new NotFoundException('Questão não encontrada.');

    return this.prisma.personalQuestion.update({
      where: { id },
      data: { isFavorite: !question.isFavorite },
    });
  }

  // ⚡ DELETAR QUESTÃO DO ACERVO
  async deletePersonalQuestion(id: string, teacherId: string) {
    return this.prisma.personalQuestion.deleteMany({
      where: { id, teacherId },
    });
  }

  // =========================================================================
  // ⚡ GESTÃO DE AULAS, SLIDES E MATERIAIS DE ESTUDO (em ordem alfabética PT-BR)
  // =========================================================================
  async listLessonsBySubject(subjectId: string) {
    const lessons = await this.prisma.lesson.findMany({
      where: { subjectId },
    });

    const formatted = lessons.map((lesson) => ({
      ...lesson,
      title: formatAcademicTitle(lesson.title),
    }));

    return sortAlphabeticallyPtBr(formatted, (l) => l.title);
  }

  async listLessonsByClass(classId: string) {
    const classData = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      include: {
        modules: {
          select: { subjectId: true },
        },
      },
    });

    if (!classData) return [];

    const subjectIds = classData.modules.map((m) => m.subjectId);

    const lessons = await this.prisma.lesson.findMany({
      where: {
        OR: [
          { classId: classData.id },
          { subjectId: { in: subjectIds } },
        ],
      },
      include: {
        subject: {
          select: { name: true },
        },
      },
    });

    const formatted = lessons.map((lesson) => ({
      ...lesson,
      title: formatAcademicTitle(lesson.title),
      subject: lesson.subject
        ? { ...lesson.subject, name: formatAcademicTitle(lesson.subject.name) }
        : lesson.subject,
    }));

    return sortAlphabeticallyPtBr(formatted, (l) => l.title);
  }

  async createLesson(data: {
    title: string;
    description?: string;
    fileUrl?: string;
    subjectId: string;
    classId?: string | null;
  }) {
    const subject = await this.prisma.subject.findUnique({
      where: { id: data.subjectId },
    });

    if (!subject) {
      throw new NotFoundException('Disciplina não encontrada.');
    }

    const cleanTitle = this.normalizeAcademicName(data.title);
    if (!cleanTitle) {
      throw new BadRequestException('Informe o título da aula.');
    }

    let validClassId: string | null = null;
    if (data.classId && typeof data.classId === 'string' && data.classId.trim() !== '') {
      const classExists = await this.prisma.class.findFirst({
        where: {
          OR: [{ id: data.classId.trim() }, { code: data.classId.trim() }],
        },
      });
      if (classExists) {
        validClassId = classExists.id;
      }
    }

    try {
      return await this.prisma.lesson.create({
        data: {
          title: cleanTitle,
          description: data.description || '',
          fileUrl: data.fileUrl || '',
          subjectId: data.subjectId,
          classId: validClassId,
        },
      });
    } catch (err) {
      console.error('[AcademicService] Erro detalhado ao criar Lesson:', err);
      throw err;
    }
  }

  async deleteLesson(id: string) {
    return this.prisma.lesson.delete({
      where: { id },
    });
  }

  // ⚡ Excluir todas as submissões de uma atividade específica de uma turma
  async deleteActivitySubmissionsFromClass(classId: string, quizId: string) {
    const targetClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      select: { id: true, code: true },
    });

    const realClassId = targetClass?.id || classId;
    const realClassCode = targetClass?.code || classId;

    const submissions = await this.prisma.examSubmission.findMany({
      where: {
        quizId,
        OR: [{ classId: realClassId }, { classId: realClassCode }],
      },
      select: { id: true },
    });

    const subIds = submissions.map((s) => s.id);

    if (subIds.length > 0) {
      await (this.prisma as any).examAnswer?.deleteMany({
        where: { submissionId: { in: subIds } },
      }).catch(() => {});

      await this.prisma.examSubmission.deleteMany({
        where: { id: { in: subIds } },
      });
    }

    await (this.prisma as any).answer?.deleteMany({
      where: {
        session: {
          quizId,
          OR: [{ classId: realClassId }, { classId: realClassCode }],
        },
      },
    }).catch(() => {});

    await (this.prisma as any).quizSession?.deleteMany({
      where: {
        quizId,
        OR: [{ classId: realClassId }, { classId: realClassCode }],
      },
    }).catch(() => {});

    return {
      success: true,
      message: 'Submissões da atividade removidas da turma com sucesso.',
      removedCount: subIds.length,
    };
  }

  // ⚡ Exclui uma tentativa específica (por submissionId ou por quizId)
  async deleteStudentSubmission(classId: string, activityIdentifier: string, userId: string) {
    let submission = await this.prisma.examSubmission.findUnique({
      where: { id: activityIdentifier },
      select: { id: true, quizId: true },
    });

    if (submission) {
      await (this.prisma as any).examAnswer?.deleteMany({
        where: { submissionId: submission.id },
      }).catch(() => {});

      await this.prisma.examSubmission.delete({
        where: { id: submission.id },
      });

      return {
        success: true,
        message: 'Tentativa específica removida com sucesso.',
      };
    }

    const targetClass = await this.prisma.class.findFirst({
      where: {
        OR: [{ id: classId }, { code: classId }],
      },
      select: { id: true, code: true },
    });

    const realClassId = targetClass?.id || classId;
    const realClassCode = targetClass?.code || classId;

    const latestSub = await this.prisma.examSubmission.findFirst({
      where: {
        quizId: activityIdentifier,
        userId,
        OR: [{ classId: realClassId }, { classId: realClassCode }],
      },
      orderBy: { submittedAt: 'desc' },
      select: { id: true },
    });

    if (latestSub) {
      await (this.prisma as any).examAnswer?.deleteMany({
        where: { submissionId: latestSub.id },
      }).catch(() => {});

      await this.prisma.examSubmission.delete({
        where: { id: latestSub.id },
      });

      return {
        success: true,
        message: 'Última tentativa da atividade removida com sucesso.',
      };
    }

    await (this.prisma as any).answer?.deleteMany({
      where: {
        userId,
        session: {
          quizId: activityIdentifier,
          OR: [{ classId: realClassId }, { classId: realClassCode }],
        },
      },
    }).catch(() => {});

    return {
      success: true,
      message: 'Registro removido com sucesso.',
    };
  }
}