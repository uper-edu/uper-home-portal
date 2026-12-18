import { execFileSync } from 'node:child_process';

function git(...args) {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  }).trimEnd();
}

function resolveCommit(ref) {
  if (ref !== 'origin/release' && !/^[0-9a-f]{7,40}$/i.test(ref)) {
    throw new Error('请输入 7 至 40 位提交 SHA');
  }
  return git('rev-parse', '--verify', `${ref}^{commit}`);
}

function requireAncestor(older, newer) {
  if (git('merge-base', older, newer) !== older) {
    throw new Error(`历史不连续，请核实 ${older} 与 ${newer} 的发布关系`);
  }
}

function previousCoverage(target) {
  const notes = JSON.parse(git('show', `${target}:src/releases/notes.json`));
  const latest = notes.sort((left, right) => right.id.localeCompare(left.id))[0];
  if (!/^\d{14}$/.test(latest?.id)) throw new Error('请手动核实上一版并指定起点');
  if (latest.source) {
    const { from, to, through } = latest.source;
    if (![from, to, through ?? to].every(sha => /^[0-9a-f]{40}$/.test(sha))) {
      throw new Error('记录范围必须使用完整的提交 SHA');
    }
    requireAncestor(resolveCommit(from), resolveCommit(to));
    requireAncestor(resolveCommit(to), target);
    if (through) requireAncestor(resolveCommit(through), resolveCommit(from));
    return { previous: latest.id, method: 'source', base: resolveCommit(through ?? to) };
  }

  const path = `src/releases/${latest.id}/zh.md`;
  const added = git('log', '--first-parent', '--diff-filter=A', '--format=%H', target, '--', path);
  if (!/^[0-9a-f]{40}$/.test(added)) throw new Error('无法唯一定位旧记录，请指定起点');
  const parent = git('rev-parse', `${added}^1`);
  const changed = git('diff', '--name-only', parent, added).split('\n');
  if (changed.some(file => file !== 'src/releases/notes.json' && !file.startsWith(`src/releases/${latest.id}/`))) {
    throw new Error(`${added} 同时包含其他改动，请核对上次发布版本并指定起点`);
  }
  return { previous: latest.id, method: 'legacy-note-parent', base: parent };
}

function inspect() {
  if (process.argv.length > 4) throw new Error('用法：node scope.mjs [终点SHA [起点SHA]]');
  if (git('rev-parse', '--is-shallow-repository') === 'true') throw new Error('请先补齐 Git 历史');
  const release = resolveCommit('origin/release');
  const target = resolveCommit(process.argv[2] ?? 'origin/release');
  requireAncestor(target, release);
  const coverage = process.argv[3]
    ? { method: 'explicit', base: resolveCommit(process.argv[3]) }
    : previousCoverage(target);
  requireAncestor(coverage.base, target);
  const range = `${coverage.base}..${target}`;
  const commits = git('log', '--reverse', '--topo-order', '--format=%H %s', range);
  const files = git('diff', '--name-status', '--find-renames', coverage.base, target);
  console.log(JSON.stringify({
    ...coverage, target, range,
    commits: commits ? commits.split('\n') : [],
    files: files ? files.split('\n') : [],
  }, null, 2));
}

try {
  inspect();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
