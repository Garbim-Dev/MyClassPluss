import {
  Controller,
  Post,
  Body,
  UseInterceptors,
  UploadedFile,
  UseGuards,
  BadRequestException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { AuthGuard } from '@nestjs/passport';
import * as fs from 'fs';

// ⚡ Garante que o diretório 'uploads' exista na raiz do backend
const uploadDir = join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const NO_TEXT_CLAUSE =
  'clean educational visual, high clarity, strictly no text, no labels, no letters, no words, no numbers, no captions, no watermark';

@Controller('upload')
@UseGuards(AuthGuard('jwt'))
export class UploadController {
  private readonly logger = new Logger(UploadController.name);

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: uploadDir,
        filename: (req, file, callback) => {
          // Remove acentos e caracteres especiais para evitar quebra no navegador mobile
          const cleanOriginalName = file.originalname
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9.-]/g, '_');

          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          const extension = extname(cleanOriginalName) || '.pdf';
          callback(null, `doc-${uniqueSuffix}${extension}`);
        },
      }),
      limits: {
        fileSize: 100 * 1024 * 1024, // ⚡ Aumentado para 100MB (adequado para PDFs e apresentações)
      },
      fileFilter: (req, file, callback) => {
        // ⚡ Permite Imagens, PDFs e Apresentações
        const allowedMimes = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'application/pdf',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ];

        const isAllowedExtension = file.originalname.match(/\.(jpg|jpeg|png|webp|gif|pdf|ppt|pptx)$/i);

        if (allowedMimes.includes(file.mimetype) || isAllowedExtension) {
          return callback(null, true);
        }

        return callback(
          new BadRequestException('Formato de arquivo não suportado! Envie imagens (JPG/PNG) ou documentos (PDF/PPT).'),
          false,
        );
      },
    }),
  )
  uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Nenhum arquivo enviado ou campo inválido.');
    }

    // ⚡ Retorna caminho relativo padronizado '/uploads/nome-do-arquivo.ext'
    const relativeUrl = `/uploads/${file.filename}`;

    return {
      success: true,
      url: relativeUrl,
      fileUrl: relativeUrl,
      filename: file.filename,
      originalName: file.originalname,
      size: file.size,
    };
  }

  // ⚡ Geração de Imagem Didática por IA via API com persistência local em /uploads
  @Post('generate-ai')
  async generateAiImage(
    @Body() body: { prompt?: string; questionTitle?: string },
  ) {
    const rawPrompt = (body?.prompt || '').trim();
    const rawTitle = (body?.questionTitle || '').trim();

    if (!rawPrompt && !rawTitle) {
      throw new BadRequestException(
        'Informe um prompt visual (imagePrompt) ou o enunciado da questão para gerar a imagem.',
      );
    }

    // Monta o prompt final garantindo sempre a proibição de texto na imagem
    const baseScene =
      rawPrompt ||
      `Realistic educational technical illustration representing the concept: ${rawTitle}`;

    const finalPrompt = baseScene.toLowerCase().includes('no text')
      ? baseScene
      : `${baseScene}, ${NO_TEXT_CLAUSE}`;

    // Seleciona provedor via .env (prioridade: explícito -> GEMINI -> OPENAI -> Pollinations gratuito)
    const configuredProvider = (process.env.AI_IMAGE_PROVIDER || '').toLowerCase().trim();
    const provider =
      configuredProvider ||
      (process.env.GEMINI_API_KEY
        ? 'gemini'
        : process.env.OPENAI_API_KEY
        ? 'openai'
        : 'pollinations');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 50000);

    try {
      let imageBuffer: Buffer;
      let extension = '.png';

      if (provider === 'gemini') {
        const result = await this.generateWithGemini(finalPrompt, controller.signal);
        imageBuffer = result.buffer;
        extension = result.extension;
      } else if (provider === 'openai') {
        const result = await this.generateWithOpenAi(finalPrompt, controller.signal);
        imageBuffer = result.buffer;
        extension = result.extension;
      } else {
        const result = await this.generateWithPollinations(finalPrompt, controller.signal);
        imageBuffer = result.buffer;
        extension = result.extension;
      }

      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const filename = `ai-${uniqueSuffix}${extension}`;
      const fullPath = join(uploadDir, filename);

      await fs.promises.writeFile(fullPath, imageBuffer);

      const relativeUrl = `/uploads/${filename}`;
      return {
        success: true,
        url: relativeUrl,
        fileUrl: relativeUrl,
        filename,
        provider,
        size: imageBuffer.length,
      };
    } catch (err: any) {
      this.logger.error(`Erro ao gerar imagem IA (${provider}): ${err?.message || err}`);
      if (err?.name === 'AbortError') {
        throw new InternalServerErrorException('Tempo limite esgotado ao gerar imagem com IA. Tente novamente.');
      }
      if (err instanceof BadRequestException) {
        throw err;
      }
      throw new InternalServerErrorException(
        err?.message || 'Não foi possível gerar a imagem com IA no momento.',
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async generateWithGemini(
    prompt: string,
    signal: AbortSignal,
  ): Promise<{ buffer: Buffer; extension: string }> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new BadRequestException('Variável GEMINI_API_KEY não configurada no .env do backend.');
    }

    const model = (process.env.AI_IMAGE_MODEL || 'imagen-3.0-generate-002').trim();

    // Suporte a modelos Gemini nativos de geração de imagem (ex.: gemini-2.5-flash-image)
    if (model.startsWith('gemini-')) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Generate an image: ${prompt}` }] }],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini API (${res.status}): ${errText.slice(0, 220)}`);
      }

      const data: any = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imagePart = parts.find((p: any) => p?.inlineData?.data);
      if (!imagePart?.inlineData?.data) {
        throw new Error('A API Gemini não retornou dados de imagem na resposta.');
      }

      const mime = imagePart.inlineData.mimeType || 'image/png';
      return {
        buffer: Buffer.from(imagePart.inlineData.data, 'base64'),
        extension: mime.includes('jpeg') || mime.includes('jpg') ? '.jpg' : '.png',
      };
    }

    // Suporte padrão aos modelos Imagen (ex.: imagen-3.0-generate-002 / imagen-4.0-generate-001)
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${apiKey}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          sampleCount: 1,
          aspectRatio: '16:9',
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Imagen API (${res.status}): ${errText.slice(0, 220)}`);
    }

    const data: any = await res.json();
    const prediction = data?.predictions?.[0];
    if (!prediction?.bytesBase64Encoded) {
      throw new Error('A API Imagen não retornou a imagem gerada.');
    }

    const mime = prediction.mimeType || 'image/png';
    return {
      buffer: Buffer.from(prediction.bytesBase64Encoded, 'base64'),
      extension: mime.includes('jpeg') || mime.includes('jpg') ? '.jpg' : '.png',
    };
  }

  private async generateWithOpenAi(
    prompt: string,
    signal: AbortSignal,
  ): Promise<{ buffer: Buffer; extension: string }> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new BadRequestException('Variável OPENAI_API_KEY não configurada no .env do backend.');
    }

    const model = (process.env.AI_IMAGE_MODEL || 'gpt-image-1').trim();
    const requestBody: any = {
      model,
      prompt,
      n: 1,
      size: '1024x1024',
    };

    if (model.startsWith('dall-e')) {
      requestBody.response_format = 'b64_json';
    }

    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
      body: JSON.stringify(requestBody),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenAI API (${res.status}): ${errText.slice(0, 220)}`);
    }

    const data: any = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) {
      throw new Error('A API OpenAI não retornou dados base64 da imagem.');
    }

    return {
      buffer: Buffer.from(b64, 'base64'),
      extension: '.png',
    };
  }

  private async generateWithPollinations(
    prompt: string,
    signal: AbortSignal,
  ): Promise<{ buffer: Buffer; extension: string }> {
    const seed = Math.floor(Math.random() * 1000000);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=576&nologo=true&seed=${seed}`;

    const res = await fetch(url, { method: 'GET', signal });
    if (!res.ok) {
      throw new Error(`Falha ao gerar imagem via Pollinations (${res.status}).`);
    }

    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      throw new Error('Resposta inesperada do serviço de imagem.');
    }

    const arrayBuffer = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      extension: contentType.includes('png') ? '.png' : '.jpg',
    };
  }
}