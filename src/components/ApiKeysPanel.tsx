'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiKeyApi } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { AlertCircle, AlertTriangle, CheckCircle, Copy, Info, Key, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export function ApiKeysPanel() {
  const { currentUser } = useAppStore();
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 创建表单
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createExpiresInDays, setCreateExpiresInDays] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // 一次性显示密钥
  const [newKeyPlaintext, setNewKeyPlaintext] = useState('');
  const [showCreatedKey, setShowCreatedKey] = useState(false);
  const [keyCopied, setKeyCopied] = useState(false);

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<ApiKeyItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiKeyApi.list();
      setKeys(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = createName.trim();
    if (!name) {
      setCreateError('名称不能为空');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const result = await apiKeyApi.create({
        name,
        expiresInDays: createExpiresInDays ? Number.parseInt(createExpiresInDays, 10) : undefined,
      });
      setNewKeyPlaintext(result.key);
      setShowCreateForm(false);
      setShowCreatedKey(true);
      setCreateName('');
      setCreateExpiresInDays('');
      await fetchKeys();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiKeyApi.delete(deleteTarget.id);
      setKeys((prev) => prev.filter((k) => k.id !== deleteTarget.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(newKeyPlaintext);
      setKeyCopied(true);
      setTimeout(() => setKeyCopied(false), 3000);
    } catch {
      // fallback: select text
    }
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  };

  const isExpired = (expiresAt: string | null) => {
    if (!expiresAt) return false;
    return new Date(expiresAt) < new Date();
  };

  const canCreateApiKey = !!currentUser;

  return (
    <div className="space-y-4">
      {/* 说明区 */}
      <div className="bg-blue-50 border border-blue-100 rounded-md p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-blue-600">
          <Info className="w-3.5 h-3.5 flex-shrink-0" />
          <span>此 Key 绑定到你的账号身份</span>
          {currentUser?.email && (
            <span className="ml-auto text-blue-400 font-normal font-mono">{currentUser.email}</span>
          )}
        </div>
        <p className="text-xs text-blue-400">
          调用「新建项目」接口时，将 owner 邮箱填入 <code className="font-mono bg-blue-100 px-0.5 rounded">owners</code>{' '}
          字段即可设为项目负责人。
        </p>
        <p className="text-xs text-blue-500 border-t border-blue-100 pt-2">
          项目权限等同于你在项目中的角色（owner / editor / viewer）
        </p>
      </div>

      {showCreatedKey && newKeyPlaintext && (
        <div className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-3 space-y-3">
          <div className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-emerald-700">密钥创建成功</p>
              <p className="text-xs text-emerald-600 mt-0.5">请立即复制并妥善保管，此密钥关闭后将不再显示。</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-emerald-100 bg-white px-3 py-2">
            <code className="flex-1 select-all break-all font-mono text-xs text-slate-700">{newKeyPlaintext}</code>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setShowCreatedKey(false);
                setNewKeyPlaintext('');
                setKeyCopied(false);
              }}
            >
              完成
            </Button>
            <Button type="button" size="sm" variant={keyCopied ? 'secondary' : 'default'} onClick={copyKey}>
              {keyCopied ? (
                <>
                  <CheckCircle className="w-3.5 h-3.5" />
                  已复制
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  复制密钥
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-500">调用 Open API 的密钥，创建后仅展示 1 次。</p>
        </div>
        <Button size="sm" onClick={() => setShowCreateForm(true)} disabled={!canCreateApiKey}>
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          新建密钥
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {showCreateForm && (
        <form onSubmit={handleCreate} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
            <div className="space-y-1.5">
              <Label htmlFor="key-name">密钥名称 *</Label>
              <Input
                id="key-name"
                value={createName}
                onChange={(e) => {
                  setCreateName(e.target.value);
                  setCreateError('');
                }}
                placeholder="如：生产环境、测试脚本"
                maxLength={100}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-expires">有效天数</Label>
              <Input
                id="key-expires"
                type="number"
                min={1}
                max={3650}
                value={createExpiresInDays}
                onChange={(e) => setCreateExpiresInDays(e.target.value)}
                placeholder="永不过期"
              />
            </div>
          </div>
          {createError && <p className="text-sm text-red-500">{createError}</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowCreateForm(false);
                setCreateName('');
                setCreateExpiresInDays('');
                setCreateError('');
              }}
            >
              取消
            </Button>
            <Button type="submit" size="sm" disabled={creating}>
              {creating ? '创建中...' : '创建'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中...</div>
      ) : keys.length === 0 ? (
        <div className="text-center py-8 text-slate-400">
          <Key className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">暂无 API 密钥</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-y-auto max-h-[260px]">
          {keys.map((key) => {
            const expired = isExpired(key.expiresAt);
            return (
              <div key={key.id} className="bg-white">
                <div className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                  <Key className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-800 truncate">{key.name}</span>
                      {expired && (
                        <Badge variant="destructive" className="text-xs py-0">
                          已过期
                        </Badge>
                      )}
                      {!key.isActive && (
                        <Badge variant="secondary" className="text-xs py-0">
                          已停用
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5">
                      <code className="text-xs text-slate-500 font-mono">{key.keyPrefix}••••••••</code>
                      <span className="text-xs text-slate-400">创建于 {formatDate(key.createdAt)}</span>
                      {key.expiresAt && (
                        <span className={`text-xs ${expired ? 'text-red-400' : 'text-slate-400'}`}>
                          {expired ? '已于' : '过期'} {formatDate(key.expiresAt)}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`停用密钥 ${key.name}`}
                    className="h-8 w-8 p-0 text-red-400 hover:text-red-600 hover:bg-red-50 flex-shrink-0"
                    onClick={() => setDeleteTarget((current) => (current?.id === key.id ? null : key))}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>

                {deleteTarget?.id === key.id && (
                  <div className="mx-4 mb-3 rounded-md border border-red-100 bg-red-50 px-3 py-2.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-red-700">确认停用这个密钥？</p>
                        <p className="text-xs text-red-500 mt-0.5">
                          使用 <span className="font-medium">{key.name}</span> 的调用将立即失效。
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deleting}
                        onClick={() => setDeleteTarget(null)}
                      >
                        取消
                      </Button>
                      <Button type="button" variant="destructive" size="sm" disabled={deleting} onClick={handleDelete}>
                        {deleting ? '处理中...' : '确认停用'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
