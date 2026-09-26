import { describe, expect, it } from 'vitest';
import { checkUrlExpiration, parseUrlExpiration } from './urlExpiration';

const iso = (d: Date | null) => d?.toISOString();

describe('parseUrlExpiration', () => {
  it('reads an absolute Unix expiry from Aliyun OSS', () => {
    const { expireTime, provider } = parseUrlExpiration('https://b.oss.com/a.png?Expires=1700000000&OSSAccessKeyId=x');
    expect(provider).toBe('aliyun-oss');
    expect(iso(expireTime)).toBe('2023-11-14T22:13:20.000Z');
  });

  it('adds the relative S3 lifetime to X-Amz-Date', () => {
    const { expireTime, provider } = parseUrlExpiration(
      'https://b.s3.com/a.png?X-Amz-Date=20231225T120000Z&X-Amz-Expires=3600',
    );
    expect(provider).toBe('aws-s3');
    expect(iso(expireTime)).toBe('2023-12-25T13:00:00.000Z');
  });

  it('takes the end of the Tencent COS signing window', () => {
    const { expireTime, provider } = parseUrlExpiration('https://b.cos.com/a.png?q-sign-time=1699999000;1700000000');
    expect(provider).toBe('tencent-cos');
    expect(iso(expireTime)).toBe('2023-11-14T22:13:20.000Z');
  });

  it('reads the Qiniu e parameter only when it is numeric', () => {
    expect(parseUrlExpiration('https://b.qiniu.com/a.png?e=1700000000').provider).toBe('qiniu');
    expect(parseUrlExpiration('https://b.qiniu.com/a.png?e=soon').provider).toBeNull();
  });

  it('returns nothing for a plain URL, an empty string or a malformed one', () => {
    for (const url of ['https://example.com/a.png', '', 'not a url']) {
      expect(parseUrlExpiration(url)).toEqual({ expireTime: null, provider: null });
    }
  });
});

describe('checkUrlExpiration', () => {
  it('reports a past expiry as expired and a future one as valid', () => {
    const past = Math.floor(Date.now() / 1000) - 60;
    const future = Math.floor(Date.now() / 1000) + 3600;
    expect(checkUrlExpiration(`https://b.oss.com/a.png?Expires=${past}`).isExpired).toBe(true);
    expect(checkUrlExpiration(`https://b.oss.com/a.png?Expires=${future}`).isExpired).toBe(false);
  });

  it('says nothing about a URL that carries no expiry', () => {
    expect(checkUrlExpiration('https://example.com/a.png').isExpired).toBe(false);
  });
});
