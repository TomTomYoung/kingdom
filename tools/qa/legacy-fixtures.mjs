// The original browser suites exercise individual rule fixtures, including old saves.
// Only their local HTTP server supplies the scenario selector. Public URLs use index.html as shipped.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

export async function readScenarioFixture(target) {
  const content = await readFile(target);
  if (basename(target) !== 'index.html') return content;
  const controls = await readFile(new URL('./legacy-setup.html', import.meta.url), 'utf8');
  return Buffer.from(content.toString().replace('<h2 id="kingdom-start">新規ゲーム</h2>', controls));
}
