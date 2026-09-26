// 简易内存缓存（进程内）用于项目元数据
// 可被多个 API 路由共享

const projectMetaCache = new Map<string, { data: any; expireAt: number }>();
const CACHE_TTL_MS = 5000; // 5秒缓存

export function getCachedProjectMeta(key: string) {
  const cached = projectMetaCache.get(key);
  if (cached && cached.expireAt > Date.now()) {
    return cached.data;
  }
  projectMetaCache.delete(key);
  return null;
}

export function setCachedProjectMeta(key: string, data: any) {
  // 限制缓存大小，防止内存泄漏
  if (projectMetaCache.size > 1000) {
    const now = Date.now();
    for (const [k, v] of projectMetaCache) {
      if (v.expireAt < now) projectMetaCache.delete(k);
    }
    // 如果还是太多，清空旧的
    if (projectMetaCache.size > 800) {
      projectMetaCache.clear();
    }
  }
  projectMetaCache.set(key, { data, expireAt: Date.now() + CACHE_TTL_MS });
}

// 使项目缓存失效
export function invalidateProjectCache(projectId: string) {
  for (const key of projectMetaCache.keys()) {
    if (key.startsWith(`project:${projectId}:`)) {
      projectMetaCache.delete(key);
    }
  }
}
