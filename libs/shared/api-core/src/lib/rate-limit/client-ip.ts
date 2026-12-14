import type { IncomingMessage } from 'node:http';
import { isIP, isIPv6 } from 'node:net';

/**
 * The address to count calls against. `header` names the one the host's edge sets
 * with the visitor's address; without it only the connection's own address is
 * believed. `X-Forwarded-For` is never read, because a caller can write it.
 */
export function clientIp(request: IncomingMessage, header?: string): string {
    const sent = header ? request.headers[header] : undefined;
    const address =
        typeof sent === 'string' && isIP(sent)
            ? sent
            : (request.socket.remoteAddress ?? 'unknown');
    return network(address);
}

/**
 * One visitor's IPv6 line holds a whole /64 and can change address at will, so
 * that prefix is counted as one.
 */
function network(address: string): string {
    const mapped = /^::ffff:([\d.]+)$/i.exec(address)?.[1];
    if (mapped) return mapped;
    if (!isIPv6(address)) return address;
    const [head, tail] = address.split('::');
    const groups = head ? head.split(':') : [];
    if (tail !== undefined) {
        const end = tail ? tail.split(':') : [];
        // A trailing IPv4 part stands for two groups.
        const width = end.length + (tail.includes('.') ? 1 : 0);
        groups.push(...Array<string>(8 - groups.length - width).fill('0'), ...end);
    }
    const prefix = groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16));
    return `${prefix.join(':')}::/64`;
}
