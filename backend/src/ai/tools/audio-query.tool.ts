import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';

export const createAudioQueryTool = (prisma: PrismaService, userId: string) =>
  tool(
    async ({ query }: { query?: string }) => {
      try {
        const audios = await prisma.audioFile.findMany({
          where: {
            userId,
            deletedAt: null,
            ...(query
              ? {
                  title: {
                    contains: query,
                    mode: 'insensitive',
                  },
                }
              : {}),
          },
          include: {
            jobs: {
              orderBy: { queuedAt: 'desc' },
              take: 1,
            },
            transcript: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        });

        if (audios.length === 0) {
          return query
            ? `No recordings found matching "${query}".`
            : 'No audio recordings uploaded yet.';
        }

        const formatted = audios
          .map((a, idx: number) => {
            const job = a.jobs[0];
            const transcriptSnippet = a.transcript?.text
              ? `Transcript: "${a.transcript.text.slice(0, 150)}..."`
              : 'Transcript: Not transcribed yet';
            return `[${idx + 1}] Title: ${a.title || 'Untitled'} (ID: ${a.id})
Status: ${job?.status || 'uploaded'} | Model: ${job?.modelId || 'dpdfnet2'} | RTF: ${job?.rtf ? Number(job.rtf).toFixed(3) : '--'}
${transcriptSnippet}`;
          })
          .join('\n\n');

        return `User Audio Library:\n\n${formatted}`;
      } catch (err) {
        return `Failed to fetch audio recordings: ${(err as Error).message}`;
      }
    },
    {
      name: 'query_user_audios',
      description:
        "Searches the user's uploaded audio library, enhancement jobs, and transcripts on the Kotha platform.",
      schema: z.object({
        query: z
          .string()
          .optional()
          .describe('Optional search keyword or title of the audio recording'),
      }),
    },
  );
