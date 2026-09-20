import { spawn } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args);
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr}`));
      }
    });
  });
}

function runFfprobe(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', args);
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`ffprobe exited with code ${code}: ${stderr}`));
      }
    });
  });
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'kotha-audio-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function convertTo16kMonoWav(input: Buffer): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const inPath = join(dir, 'input');
    const outPath = join(dir, 'output.wav');
    await writeFile(inPath, input);
    await runFfmpeg([
      '-y',
      '-i',
      inPath,
      '-ac',
      '1',
      '-ar',
      '16000',
      '-sample_fmt',
      's16',
      outPath,
    ]);
    return readFile(outPath);
  });
}

export async function convertWavToMp3(wavInput: Buffer): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const inPath = join(dir, 'input.wav');
    const outPath = join(dir, 'output.mp3');
    await writeFile(inPath, wavInput);
    await runFfmpeg([
      '-y',
      '-i',
      inPath,
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '128k',
      outPath,
    ]);
    return readFile(outPath);
  });
}

export async function getAudioDurationSeconds(input: Buffer): Promise<number> {
  return withTempDir(async (dir) => {
    const inPath = join(dir, 'input');
    await writeFile(inPath, input);
    const stdout = await runFfprobe([
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      inPath,
    ]);
    return parseFloat(stdout.trim());
  });
}
