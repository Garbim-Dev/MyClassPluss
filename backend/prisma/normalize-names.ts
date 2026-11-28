import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  formatPersonName,
  formatAcademicTitle,
} from '../src/common/utils/text-format.util';

async function main() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  });
  const prisma = new PrismaClient({ adapter });

  try {
    // 1. Padronizar nomes e apelidos de todos os usuários (alunos e professores)
    const users = await prisma.user.findMany({
      select: { id: true, name: true, nickname: true },
    });

    let updatedUsers = 0;
    for (const u of users) {
      const nextName = formatPersonName(u.name);
      const nextNickname = u.nickname ? formatPersonName(u.nickname) : null;

      if (nextName !== u.name || nextNickname !== u.nickname) {
        await prisma.user.update({
          where: { id: u.id },
          data: { name: nextName, nickname: nextNickname },
        });
        updatedUsers++;
      }
    }

    // 2. Padronizar Instituições e Cursos
    const institutions = await prisma.institution.findMany({ select: { id: true, name: true } });
    for (const inst of institutions) {
      const nextName = formatAcademicTitle(inst.name);
      if (nextName !== inst.name) {
        await prisma.institution.update({ where: { id: inst.id }, data: { name: nextName } });
      }
    }

    const courses = await prisma.course.findMany({ select: { id: true, name: true } });
    for (const course of courses) {
      const nextName = formatAcademicTitle(course.name);
      if (nextName !== course.name) {
        await prisma.course.update({ where: { id: course.id }, data: { name: nextName } });
      }
    }

    console.log(`Padronização concluída: ${updatedUsers} usuário(s) atualizado(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Erro na padronização:', err);
  process.exit(1);
});