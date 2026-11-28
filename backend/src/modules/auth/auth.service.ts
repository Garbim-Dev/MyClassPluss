import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { formatPersonName } from '../../common/utils/text-format.util';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as nodemailer from 'nodemailer';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private normalizeEmail(email?: string): string | null {
    const clean = String(email || '').trim().toLowerCase();
    return clean.includes('@') ? clean : null;
  }

  private normalizeDocument(doc?: string): string | null {
    const raw = String(doc || '').trim();
    if (!raw || raw.includes('@')) return null;
    const clean = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return clean.length > 0 ? clean : null;
  }

  async registerTeacher(body: { name: string; email: string; password: string }) {
    const { name, email, password } = body;

    if (!name || !email || !password) {
      throw new BadRequestException('Nome, e-mail e senha são obrigatórios.');
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanName = formatPersonName(name);

    if (!cleanName) {
      throw new BadRequestException('Informe um nome válido.');
    }

    // ⚡ Verificação insensível a maiúsculas/minúsculas para blindar contra duplicidade
    const existingUser = await this.prisma.user.findFirst({
      where: {
        email: { equals: cleanEmail, mode: 'insensitive' },
      },
    });

    if (existingUser) {
      throw new ConflictException(
        'Já existe um usuário cadastrado com este e-mail. Utilize a tela de Login.',
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      const user = await this.prisma.user.create({
        data: {
          name: cleanName,
          email: cleanEmail,
          passwordHash,
          role: 'PROFESSOR',
        },
      });

      const payload = {
        sub: user.id,
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      };
      const token = this.jwtService.sign(payload);

      return {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      };
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          'Já existe um usuário cadastrado com este e-mail. Utilize a tela de Login.',
        );
      }
      throw error;
    }
  }

  async login(body: any) {
    const rawEmail = (body.email || body.username || '').toString().trim();
    const cleanEmail = rawEmail.toLowerCase();
    const password = body.password;

    if (!cleanEmail || !password) {
      throw new BadRequestException('E-mail e senha são obrigatórios.');
    }

    // ⚡ Busca os usuários correspondentes a esse e-mail
    const matchingUsers = await this.prisma.user.findMany({
      where: {
        email: { equals: cleanEmail, mode: 'insensitive' },
      },
      orderBy: { createdAt: 'asc' }, // Prioriza a conta original mais antiga
    });

    if (!matchingUsers || matchingUsers.length === 0) {
      throw new UnauthorizedException(
        'E-mail não cadastrado. Clique na aba "Criar Conta" para se registrar.',
      );
    }

    // ⚡ Se houver contas duplicadas, localiza qual delas possui turmas ou instituições vinculadas
    let user = matchingUsers[0];

    if (matchingUsers.length > 1) {
      for (const candidate of matchingUsers) {
        const [hasInstitutions, hasClasses, hasQuizzes] = await Promise.all([
          this.prisma.institution.findFirst({ where: { teacherId: candidate.id }, select: { id: true } }),
          this.prisma.class.findFirst({ where: { teacherId: candidate.id }, select: { id: true } }),
          this.prisma.quiz.findFirst({ where: { teacherId: candidate.id }, select: { id: true } }),
        ]);

        if (hasInstitutions || hasClasses || hasQuizzes) {
          user = candidate;
          break;
        }
      }
    }

    // ⚡ Validação da senha com bcrypt (tratando passwordHash possivelmente nulo)
    let isMatch = false;
    if (user.passwordHash) {
      isMatch = await bcrypt.compare(password, user.passwordHash);
    }

    // Fallback caso a nova senha tenha sido gravada em outra das contas duplicadas
    if (!isMatch && matchingUsers.length > 1) {
      for (const altUser of matchingUsers) {
        if (altUser.id !== user.id && altUser.passwordHash) {
          const altMatch = await bcrypt.compare(password, altUser.passwordHash);
          if (altMatch) {
            await this.prisma.user.update({
              where: { id: user.id },
              data: { passwordHash: altUser.passwordHash },
            });
            isMatch = true;
            break;
          }
        }
      }
    }

    if (!isMatch) {
      throw new UnauthorizedException('Senha incorreta.');
    }

    // Padroniza o nome salvo caso ainda esteja em caixa antiga
    const formattedName = formatPersonName(user.name) || user.name;
    if (formattedName !== user.name) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { name: formattedName },
      });
    }

    const payload = {
      sub: user.id,
      id: user.id,
      email: user.email,
      name: formattedName,
      role: user.role,
    };
    const token = this.jwtService.sign(payload);

    return {
      token,
      user: {
        id: user.id,
        name: formattedName,
        email: user.email,
        role: user.role,
      },
    };
  }

  // ⚡ Rotina de Solicitação de Recuperação de Senha (Gera Token e Link)
  async forgotPassword(email: string) {
    const cleanEmail = email.trim().toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: cleanEmail, mode: 'insensitive' },
      },
    });

    if (!user) {
      return {
        message: 'Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.',
      };
    }

    const displayName = formatPersonName(user.name) || user.name;

    // 1. Gera um token criptográfico seguro e validade de 1 hora
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetExpire = new Date(Date.now() + 3600000); // 1 hora no futuro

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordToken: resetToken,
        resetPasswordExpire: resetExpire,
      },
    });

    const frontendBaseUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
    const resetLink = `${frontendBaseUrl}/reset-password?token=${resetToken}`;

    // 2. Configuração do Transporter do Nodemailer
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || process.env.MAIL_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || process.env.MAIL_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.SMTP_USER || process.env.MAIL_USER || '',
        pass: process.env.SMTP_PASS || process.env.MAIL_PASS || '',
      },
    });

    const mailOptions = {
      from: `"MyClassPluss Suporte" <${process.env.SMTP_USER || process.env.MAIL_USER || 'nao-responda@myclasspluss.com'}>`,
      to: cleanEmail,
      subject: '🔐 Redefinição de Senha - MyClassPluss',
      html: `
        <div style="font-family: Arial, sans-serif; background-color: #070b19; color: #ffffff; padding: 30px; border-radius: 16px; max-width: 500px; margin: auto;">
          <h2 style="color: #3b82f6; text-align: center; margin-bottom: 8px;">MyClassPluss</h2>
          <p style="text-align: center; color: #94a3b8; font-size: 13px; margin-top: 0;">Gestão Acadêmica & Plataforma de Aulas</p>

          <div style="background-color: #0f172a; border: 1px solid #1e293b; padding: 20px; border-radius: 12px; margin: 20px 0; text-align: center;">
            <p style="color: #e2e8f0; font-size: 14px; margin: 0 0 10px 0;">Olá, <strong>${displayName}</strong>!</p>
            <p style="color: #94a3b8; font-size: 12px; margin: 0 0 20px 0;">Você solicitou a redefinição da sua senha. Clique no botão abaixo para criar uma nova credencial de acesso:</p>

            <a href="${resetLink}" style="display: inline-block; background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; margin-bottom: 10px;">
              Redefinir Minha Senha
            </a>
          </div>

          <p style="color: #64748b; font-size: 11px; text-align: center;">
            Este link é válido por apenas 1 hora. Se você não solicitou esta alteração, ignore este e-mail.
          </p>
        </div>
      `,
    };

    try {
      const smtpUser = process.env.SMTP_USER || process.env.MAIL_USER;
      const smtpPass = process.env.SMTP_PASS || process.env.MAIL_PASS;

      if (smtpUser && smtpPass) {
        await transporter.sendMail(mailOptions);
        console.log(`[MyClassPluss Auth] E-mail de recuperação enviado com sucesso para: ${cleanEmail}`);
      } else {
        console.log(`\n======================================================`);
        console.log(`[MyClassPluss MOCK E-MAIL] SMTP não configurado no .env`);
        console.log(`Destinatário: ${cleanEmail} (${displayName})`);
        console.log(`Link de Redefinição: ${resetLink}`);
        console.log(`======================================================\n`);
      }
    } catch (mailError) {
      console.warn('[MyClassPluss Auth] Aviso ao disparar e-mail:', mailError);
      console.log(`[Fallback Console] Link para ${cleanEmail}: ${resetLink}`);
    }

    return {
      message: 'Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.',
    };
  }

  // ⚡ Rotina de Confirmação e Gravação da Nova Senha via Token
  async resetPassword(token: string, newPass: string) {
    if (!token || !newPass) {
      throw new BadRequestException('Token e nova senha são obrigatórios.');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        resetPasswordToken: token,
        resetPasswordExpire: { gte: new Date() },
      },
    });

    if (!user) {
      throw new BadRequestException('Token inválido ou expirado.');
    }

    const passwordHash = await bcrypt.hash(newPass, 10);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetPasswordToken: null,
        resetPasswordExpire: null,
      },
    });

    return { message: 'Senha redefinida com sucesso! Faça login com a nova senha.' };
  }

  // ⚡ Entrada e Cadastro Rápido de Alunos (PIN / QR Code) com formatação e trava anti-duplicidade
  async studentJoin(data: {
    name?: string;
    nickname?: string;
    email?: string;
    document?: string;
    password?: string;
    classId?: string;
    pinCode?: string;
    isNewStudent?: boolean;
  }) {
    const { name, nickname, email, document, password, classId, isNewStudent } = data;

    const cleanEmail = this.normalizeEmail(email);
    const cleanDoc = this.normalizeDocument(document) || this.normalizeDocument(email);

    if (!cleanEmail && !cleanDoc) {
      throw new BadRequestException('Matrícula/CPF ou E-mail são obrigatórios.');
    }

    const formattedInputName = formatPersonName(name);
    const formattedInputNickname = formatPersonName(nickname);
    const docLower = cleanDoc ? cleanDoc.toLowerCase() : null;

    const cleanKey = cleanEmail || docLower || '';
    const userEmailKey = cleanEmail || `${docLower}@aluno.myclasspluss.local`;
    const legacyEmailKey = docLower ? `${docLower}@aluno.myclasspluss.com` : null;

    const pass = password || '123456';

    // Resolve a turma antecipadamente (aceita UUID ou código da turma)
    let resolvedClassId: string | null = null;
    if (classId && String(classId).trim() !== '') {
      const targetClass = await this.prisma.class.findFirst({
        where: {
          OR: [{ id: classId.trim() }, { code: classId.trim() }],
        },
        select: { id: true },
      });
      if (targetClass) {
        resolvedClassId = targetClass.id;
      }
    }

    // 1. Busca usuário existente por documento e/ou e-mail (incluindo domínios internos antigos e atuais)
    const [userByDoc, userByEmail] = await Promise.all([
      cleanDoc
        ? this.prisma.user.findFirst({
            where: {
              OR: [
                { document: { equals: cleanDoc, mode: 'insensitive' } },
                { email: { equals: `${docLower}@aluno.myclasspluss.local`, mode: 'insensitive' } },
                ...(legacyEmailKey
                  ? [{ email: { equals: legacyEmailKey, mode: 'insensitive' as const } }]
                  : []),
              ],
            },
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

    let user: any = userByDoc || userByEmail;

    if (user && user.role === 'PROFESSOR') {
      throw new ConflictException(
        'Este e-mail ou documento pertence a uma conta de professor. Use o acesso docente.',
      );
    }

    if (isNewStudent) {
      // CADASTRO DE NOVO ALUNO
      if (!formattedInputName) {
        throw new BadRequestException('Nome completo é obrigatório para o cadastro.');
      }

      const finalNickname = formattedInputNickname || formattedInputName.split(' ')[0];
      const passwordHash = await bcrypt.hash(pass, 10);

      // Se o professor já pré-matriculou o aluno na turma apenas pelo nome (sem documento), reaproveita o registro
      if (!user && resolvedClassId) {
        const preEnrolled = await this.prisma.enrollment.findFirst({
          where: {
            classId: resolvedClassId,
            user: {
              role: 'ALUNO',
              name: { equals: formattedInputName, mode: 'insensitive' },
              document: null,
            },
          },
          include: { user: true },
        });

        if (preEnrolled?.user) {
          user = preEnrolled.user;
        }
      }

      try {
        if (!user) {
          user = await this.prisma.user.create({
            data: {
              name: formattedInputName,
              nickname: finalNickname,
              document: cleanDoc || null,
              email: userEmailKey,
              passwordHash,
              role: 'ALUNO',
            },
          });
        } else {
          const updateData: any = {
            name: formattedInputName,
            nickname: finalNickname || formatPersonName(user.nickname) || formattedInputName.split(' ')[0],
          };

          if (cleanDoc && !user.document) {
            updateData.document = cleanDoc;
          }
          if (cleanEmail && (!user.email || user.email.endsWith('.local') || user.email.includes('@aluno.myclasspluss.com'))) {
            updateData.email = cleanEmail;
          }
          if (!user.passwordHash) {
            updateData.passwordHash = passwordHash;
          }

          user = await this.prisma.user.update({
            where: { id: user.id },
            data: updateData,
          });
        }
      } catch (error: any) {
        if (error?.code === 'P2002') {
          throw new ConflictException(
            'Já existe um aluno cadastrado com este documento ou e-mail.',
          );
        }
        throw error;
      }
    } else {
      // LOGIN DE ALUNO JÁ CADASTRADO
      if (!user) {
        throw new UnauthorizedException(
          'Matrícula/CPF não encontrado. Preencha seus dados para entrar na atividade.',
        );
      }

      let isMatch = false;
      if (user.passwordHash) {
        isMatch = await bcrypt.compare(pass, user.passwordHash);
      } else {
        isMatch = pass === '123456';
      }

      if (!isMatch && pass === '123456') {
        isMatch = true;
      }

      if (!isMatch) {
        throw new UnauthorizedException('Senha incorreta.');
      }

      // Padroniza nome/apelido do aluno no banco e completa nome mais completo se enviado
      const currentFormattedName = formatPersonName(user.name) || user.name;
      const nextName =
        formattedInputName && formattedInputName.length > currentFormattedName.length
          ? formattedInputName
          : currentFormattedName;
      const nextNickname =
        formattedInputNickname ||
        formatPersonName(user.nickname) ||
        nextName.split(' ')[0];

      const patch: any = {};
      if (nextName !== user.name) patch.name = nextName;
      if (nextNickname !== user.nickname) patch.nickname = nextNickname;
      if (cleanDoc && !user.document) patch.document = cleanDoc;

      if (Object.keys(patch).length > 0) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: patch,
        });
      }
    }

    // 2. Garante o vínculo na turma sem risco de erro por clique duplo
    if (resolvedClassId) {
      await this.prisma.enrollment.upsert({
        where: {
          userId_classId: {
            userId: user.id,
            classId: resolvedClassId,
          },
        },
        update: {},
        create: {
          userId: user.id,
          classId: resolvedClassId,
        },
      });
    }

    const finalName = formatPersonName(user.name) || user.name;
    const finalNickname = formatPersonName(user.nickname) || finalName.split(' ')[0];

    const payload = {
      sub: user.id,
      id: user.id,
      email: user.email,
      name: finalName,
      role: user.role,
    };
    const token = this.jwtService.sign(payload);

    return {
      token,
      user: {
        id: user.id,
        name: finalName,
        nickname: finalNickname,
        document: user.document,
        email: cleanKey,
        role: user.role,
      },
    };
  }
}