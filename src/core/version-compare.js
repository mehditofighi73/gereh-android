/** Semantic-version helpers shared by the updater and «چه‌خبر؟». */

const VERSION_PATTERN = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/;

export function isValidVersion(value) {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

export function compareVersions(left, right) {
  const parse = (value) => {
    const match = VERSION_PATTERN.exec(String(value));
    if (!match) throw new Error('Invalid semantic version: ' + value);
    return {
      core: match.slice(1, 4).map(Number),
      stage: match[4] ? ({ alpha: 0, beta: 1, rc: 2 }[match[4]]) : 3,
      stageNumber: match[5] ? Number(match[5]) : 0,
    };
  };
  const a = parse(left);
  const b = parse(right);
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  }
  if (a.stage !== b.stage) return a.stage < b.stage ? -1 : 1;
  return Math.sign(a.stageNumber - b.stageNumber);
}
