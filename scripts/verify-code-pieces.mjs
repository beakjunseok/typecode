// '코드 쓰기'의 프로그램을 실제 컴파일러로 돌려 적어 둔 결과와 같은지 본다. 컴파일러가 없는 언어는 건너뛴다.
// 사용: node scripts/verify-code-pieces.mjs [언어들=javascript,python,...]
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CODE_PIECES, CODE_PROBLEMS } from '../public/js/code-pieces.js';

const TOOLCHAINS = {
  javascript: { file: 'main.js', needs: 'node', run: 'node main.js' },
  typescript: { file: 'main.ts', needs: 'tsc', run: 'tsc --target es2020 --strict --types "" --lib es2020,dom main.ts && node main.js' },
  python: { file: 'main.py', needs: 'python3', run: 'python3 main.py' },
  java: { file: 'Main.java', needs: 'javac', run: 'javac Main.java && java Main' },
  c: { file: 'main.c', needs: 'gcc', run: 'gcc -Wall -Werror main.c -o main && ./main' },
  cpp: { file: 'main.cpp', needs: 'g++', run: 'g++ -std=c++17 main.cpp -o main && ./main' },
  csharp: { file: 'main.cs', needs: 'mcs', run: 'mcs main.cs && mono main.exe' },
  go: { file: 'main.go', needs: 'go', run: 'go run main.go' },
  rust: { file: 'main.rs', needs: 'rustc', run: 'rustc main.rs && ./main' },
  kotlin: { file: 'main.kt', needs: 'kotlinc', run: 'kotlinc main.kt -include-runtime -d main.jar && java -jar main.jar' },
  swift: { file: 'main.swift', needs: 'swift', run: 'swift main.swift' }
};

const installed = command => {
  try { execSync(`command -v ${command}`, { stdio: 'ignore', shell: '/bin/bash' }); return true; } catch { return false; }
};

const only = process.argv[2]?.split(',') ?? Object.keys(TOOLCHAINS);
let failures = 0;
for (const language of only) {
  const { file, needs, run } = TOOLCHAINS[language];
  if (!installed(needs)) {
    console.log(`건너뜀 ${language}: ${needs} 없음`);
    continue;
  }
  for (const [problem, code] of Object.entries(CODE_PIECES[language])) {
    const folder = mkdtempSync(join(tmpdir(), 'code-piece-'));
    try {
      writeFileSync(join(folder, file), `${code}\n`);
      const output = execSync(run, { cwd: folder, encoding: 'utf8', shell: '/bin/bash', stdio: ['ignore', 'pipe', 'pipe'] }).replaceAll('\r', '').trim();
      if (output !== CODE_PROBLEMS[problem].output) throw new Error(`결과가 다르다: ${JSON.stringify(output)}`);
    } catch (error) {
      failures++;
      console.error(`실패 ${language}/${problem}: ${error.stderr || error.stdout || error.message}`);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
  console.log(`확인 ${language}: ${Object.keys(CODE_PIECES[language]).length}개`);
}
process.exitCode = failures ? 1 : 0;
