import type { IncomingMessage } from 'node:http';
import { clientIp } from './client-ip';

const HEADER = 'cf-connecting-ip';

const request = (remoteAddress: string, headers: Record<string, string> = {}) =>
    ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;

describe('clientIp', () => {
    it('believes no header unless one is named', () => {
        const forged = request('10.0.0.1', {
            [HEADER]: '203.0.113.9',
            'x-forwarded-for': '203.0.113.9',
        });
        expect(clientIp(forged)).toBe('10.0.0.1');
    });

    it('reads only the named header', () => {
        const proxied = request('10.0.0.1', {
            [HEADER]: '203.0.113.7',
            'x-forwarded-for': '198.51.100.1, 203.0.113.7',
        });
        expect(clientIp(proxied, HEADER)).toBe('203.0.113.7');
    });

    it('falls back to the connection when the header is not one address', () => {
        for (const value of ['', 'nonsense', '203.0.113.7, 10.0.0.2']) {
            expect(clientIp(request('10.0.0.1', { [HEADER]: value }), HEADER)).toBe(
                '10.0.0.1',
            );
        }
    });

    it('counts an IPv6 /64 as one address', () => {
        const key = '2001:db8:0:1::/64';
        expect(clientIp(request('2001:db8:0:1::5'))).toBe(key);
        expect(clientIp(request('2001:0DB8:0000:0001:aaaa:bbbb:cccc:dddd'))).toBe(key);
        expect(clientIp(request('2001:db8::1:0:0:0:9'))).toBe(key);
        expect(clientIp(request('2001:db8:0:2::5'))).not.toBe(key);
        expect(clientIp(request('::1'))).toBe('0:0:0:0::/64');
    });

    it('reads an IPv4 address written as IPv6', () => {
        expect(clientIp(request('::ffff:203.0.113.7'))).toBe('203.0.113.7');
    });
});
