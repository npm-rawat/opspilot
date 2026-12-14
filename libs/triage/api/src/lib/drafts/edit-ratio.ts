/** Levenshtein distance over the longer length: 0 is unchanged, 1 is all new. */
export function editRatio(before: string, after: string): number {
    const longer = Math.max(before.length, after.length);
    if (!longer) return 0;
    let row = Array.from({ length: after.length + 1 }, (_, i) => i);
    for (let i = 1; i <= before.length; i++) {
        const next = [i];
        for (let j = 1; j <= after.length; j++) {
            const changed = before[i - 1] === after[j - 1] ? 0 : 1;
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + changed);
        }
        row = next;
    }
    return row[after.length] / longer;
}
