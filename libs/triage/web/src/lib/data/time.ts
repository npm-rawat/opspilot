/** "4m", "2h" or "7d". */
export function duration(minutes: number): string {
    if (minutes >= 1440) return `${Math.floor(minutes / 1440)}d`;
    if (minutes >= 60) return `${Math.floor(minutes / 60)}h`;
    return `${Math.max(1, Math.round(minutes))}m`;
}

export const minutesSince = (iso: string) => (Date.now() - Date.parse(iso)) / 60_000;

export const age = (iso: string) => duration(minutesSince(iso));
