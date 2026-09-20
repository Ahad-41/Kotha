import { ConfigService } from '@nestjs/config';
import { MlServiceClient } from './ml-service.client';
import { MlServiceError } from './ml-service.types';

describe('MlServiceClient', () => {
  let client: MlServiceClient;
  let configService: { getOrThrow: jest.Mock; get: jest.Mock };
  let fetchMock: jest.Mock;

  beforeEach(() => {
    configService = {
      getOrThrow: jest.fn().mockReturnValue('http://ml-service:8000'),
      get: jest.fn().mockReturnValue(undefined),
    };
    client = new MlServiceClient(configService as unknown as ConfigService);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  describe('getModels', () => {
    it('returns the parsed model list', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => [
          {
            id: 'dpdfnet2',
            label: 'Balanced',
            supportsStreaming: true,
            avgRtf: 0.08,
            params: 2490000,
            license: 'Apache-2.0',
            isDefault: true,
          },
        ],
      });

      const models = await client.getModels();

      expect(models).toHaveLength(1);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://ml-service:8000/v1/models',
        { headers: {} },
      );
    });

    it('throws MlServiceError when the response is not ok', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 503 });

      await expect(client.getModels()).rejects.toBeInstanceOf(MlServiceError);
    });

    it('sends X-Internal-Key when configured', async () => {
      configService.get.mockReturnValue('secret');
      fetchMock.mockResolvedValue({ ok: true, json: async () => [] });

      await client.getModels();

      expect(fetchMock).toHaveBeenCalledWith(
        'http://ml-service:8000/v1/models',
        {
          headers: { 'X-Internal-Key': 'secret' },
        },
      );
    });
  });

  describe('enhance', () => {
    it('posts multipart form data and parses timing headers', async () => {
      const responseBuffer = Buffer.from('wav-bytes');
      fetchMock.mockResolvedValue({
        ok: true,
        arrayBuffer: async () =>
          responseBuffer.buffer.slice(
            responseBuffer.byteOffset,
            responseBuffer.byteOffset + responseBuffer.byteLength,
          ),
        headers: new Map([
          ['x-processing-ms', '123.4'],
          ['x-audio-seconds', '5.000'],
          ['x-rtf', '0.025'],
        ]) as unknown as Headers,
      });

      const result = await client.enhance({
        wav: Buffer.from('input'),
        model: 'dpdfnet2',
        strength: 1,
      });

      expect(result.processingMs).toBeCloseTo(123.4);
      expect(result.audioSeconds).toBeCloseTo(5.0);
      expect(result.rtf).toBeCloseTo(0.025);
      expect(result.buffer.toString()).toBe('wav-bytes');

      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('http://ml-service:8000/v1/enhance');
      expect(options.method).toBe('POST');
      expect(options.body).toBeInstanceOf(FormData);
    });

    it('throws MlServiceError with the ml-service error code on failure', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({
          error: { code: 'MODEL_NOT_FOUND', message: 'Unknown model' },
        }),
      });

      await expect(
        client.enhance({ wav: Buffer.from('x'), model: 'nope', strength: 1 }),
      ).rejects.toMatchObject({
        status: 404,
        code: 'MODEL_NOT_FOUND',
      });
    });
  });
});
