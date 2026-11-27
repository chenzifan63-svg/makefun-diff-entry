import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

setFlagsFromString('--no-incremental-marking');
const { run } = await import('./solve.js');
const cases = JSON.parse(readFileSync(join(process.env.MAKEFUN_INPUT_DIR ?? '/input', 'cases.json'), 'utf8'));
const answers = cases.map(({ input }: { input: { old: string; new: string } }) => run(input));
writeFileSync(join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', 'answers.json'), JSON.stringify(answers));
