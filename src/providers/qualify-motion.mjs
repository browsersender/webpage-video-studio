#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMotionRuntimeReceipt } from './motion.mjs';

function usage() {
  return [
    'Read-only local motion qualification (writes only the new receipt; never renders or downloads).',
    '',
    'AnimateDiff:',
    '  node src/providers/qualify-motion.mjs --provider animatediff --receipt ABSOLUTE_JSON --base-model ABSOLUTE_PATH --motion-adapter ABSOLUTE_PATH [--python ABSOLUTE_EXE] [--ffmpeg ABSOLUTE_EXE] [--ffprobe ABSOLUTE_EXE]',
  ].join('\n');
}

function argumentsOf(values) {
  const result = {};
  for (let index = 0; index < values.length; index += 1) {
    const key = values[index];
    if (key === '--help' || key === '-h') return { help: true };
    if (!key.startsWith('--') || index + 1 >= values.length || values[index + 1].startsWith('--')) throw new Error(`Expected a value after ${key}.`);
    if (Object.hasOwn(result, key)) throw new Error(`Repeated option ${key}.`);
    result[key] = values[++index];
  }
  const known = new Set(['--provider', '--receipt', '--python', '--base-model', '--motion-adapter', '--ffmpeg', '--ffprobe']);
  const unknown = Object.keys(result).filter(key => !known.has(key));
  if (unknown.length) throw new Error(`Unknown options: ${unknown.join(', ')}.`);
  return result;
}

export async function runMotionQualificationCli(values = process.argv.slice(2)) {
  const options = argumentsOf(values);
  if (options.help) return { help: usage() };
  const settings = {
    ...(options['--ffmpeg'] ? { ffmpegPath: options['--ffmpeg'] } : {}),
    ...(options['--ffprobe'] ? { ffprobePath: options['--ffprobe'] } : {}),
    motionRuntime: {
      provider: options['--provider'],
      receiptPath: options['--receipt'],
      ...(options['--python'] ? { pythonPath: options['--python'] } : {}),
      ...(options['--base-model'] ? { baseModelPath: options['--base-model'] } : {}),
      ...(options['--motion-adapter'] ? { motionAdapterPath: options['--motion-adapter'] } : {}),
    },
  };
  return createMotionRuntimeReceipt(settings);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runMotionQualificationCli();
    process.stdout.write(`${result.help || JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error.code ? `${error.code}: ` : ''}${error.message}\n`);
    process.exitCode = 1;
  }
}
