'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { tokenManager } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import {
  Activity,
  ArrowLeft,
  Clock,
  Database,
  Edit3,
  FileText,
  Flame,
  FolderKanban,
  HardDrive,
  RefreshCw,
  Search,
  Shield,
  Star,
  Table2,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

// 监控数据类型
interface MonitorData {
  storage: {
    totalSize: string;
    tables: Array<{ name: string; size: string; rows: number }>;
  };
  stats: {
    users: { total: number; todayNew: number };
    projects: { total: number; todayNew: number };
    data: { rows: number; cells: number; fields: number; historyEntries: number };
  };
  recentUsers: Array<{
    id: string;
    name: string;
    email: string;
    isAdmin: boolean;
    createdAt: string;
    projectCount: number;
  }>;
  topProjects: Array<{
    id: string;
    name: string;
    owner: string;
    ownerId?: string;
    rows: number;
    fields: number;
    members: number;
    createdAt: string;
    updatedAt: string;
  }>;
  userAnalytics: {
    recentActiveProjects: Array<{
      id: string;
      name: string;
      owner: string;
      ownerId?: string;
      rows: number;
      fields: number;
      members: number;
      historyCount: number;
      updatedAt: string;
      createdAt: string;
    }>;
    weeklyActiveUsers: Array<{
      userId: string;
      name: string;
      email: string;
      editCount: number;
    }>;
    userContributions: Array<{
      id: string;
      name: string;
      email: string;
      ownedProjects: number;
      joinedProjects: number;
      totalEdits: number;
      createdAt: string;
    }>;
    actionTypeDistribution: Array<{ actionType: string; count: number }>;
    focusProjects: Array<{
      id: string;
      name: string;
      owner: string;
      ownerId?: string;
      memberCount: number;
      members: Array<{ name: string; role: string }>;
      rows: number;
      fields: number;
      historyCount: number;
      updatedAt: string;
      createdAt: string;
      activityScore: number;
    }>;
  };
  allUsers: Array<{
    id: string;
    name: string;
    email: string;
    isAdmin: boolean;
    createdAt: string;
    updatedAt: string;
    ownedProjects: number;
    joinedProjects: number;
    totalEdits: number;
  }>;
  timestamp: string;
}

// 统计卡片组件
function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ElementType;
  trend?: number;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-1">
            {trend !== undefined && trend > 0 && <span className="text-green-600">+{trend} </span>}
            {subtitle}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// 操作类型中文映射
const ACTION_TYPE_LABELS: Record<string, string> = {
  cell_update: '编辑单元格',
  row_add: '新增行',
  row_delete: '删除行',
  field_add: '新增字段',
  field_update: '编辑字段',
  field_delete: '删除字段',
  project_create: '创建项目',
  project_update: '更新项目',
  batch_update: '批量更新',
  import: '导入数据',
};

export default function AdminPage() {
  const router = useRouter();
  const { currentUser, restoreSession } = useAppStore();
  const [data, setData] = useState<MonitorData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSessionChecked, setIsSessionChecked] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');

  useEffect(() => {
    restoreSession().then(() => setIsSessionChecked(true));
  }, [restoreSession]);

  const loadMonitorData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch('/api/admin/monitor', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `请求失败 (${response.status})`);
      }
      setData(await response.json());
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '加载失败';
      setError(errorMessage);
      if (errorMessage.includes('权限') || errorMessage.includes('403')) {
        setTimeout(() => router.push('/'), 3000);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (!isSessionChecked) return;
    if (!currentUser) {
      router.push('/');
      return;
    }
    if (!currentUser.isAdmin) {
      setError('无管理员权限，即将跳转...');
      setTimeout(() => router.push('/'), 2000);
      return;
    }
    loadMonitorData();
  }, [isSessionChecked, currentUser, router, loadMonitorData]);

  const formatNumber = (num: number) => num.toLocaleString('zh-CN');

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  const formatRelativeTime = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return `${minutes} 分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} 小时前`;
    const days = Math.floor(hours / 24);
    return `${days} 天前`;
  };

  if (!isSessionChecked || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="text-muted-foreground">加载监控数据...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="w-96">
          <CardHeader>
            <CardTitle className="text-destructive">访问失败</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground mb-4">{error}</p>
            <Button onClick={() => router.push('/')} variant="outline">
              <ArrowLeft className="h-4 w-4 mr-2" />
              返回首页
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" aria-label="返回首页" onClick={() => router.push('/')}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              <h1 className="text-xl font-semibold">系统监控</h1>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">更新于 {formatDate(data.timestamp)}</span>
            <Button onClick={loadMonitorData} variant="outline" size="sm">
              <RefreshCw className="h-4 w-4 mr-2" />
              刷新
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-3 lg:w-[400px]">
            <TabsTrigger value="overview" className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              概览
            </TabsTrigger>
            <TabsTrigger value="storage" className="flex items-center gap-2">
              <HardDrive className="h-4 w-4" />
              存储
            </TabsTrigger>
            <TabsTrigger value="analytics" className="flex items-center gap-2">
              <Activity className="h-4 w-4" />
              用户分析
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div
                onClick={() => setUserDialogOpen(true)}
                className="cursor-pointer transition-[transform,box-shadow] hover:scale-[1.02] hover:shadow-md"
                title="点击查看用户明细"
              >
                <StatCard
                  title="用户总数"
                  value={formatNumber(data.stats.users.total)}
                  subtitle="今日新增 · 点击查看明细"
                  trend={data.stats.users.todayNew}
                  icon={Users}
                />
              </div>
              <StatCard
                title="项目总数"
                value={formatNumber(data.stats.projects.total)}
                subtitle="今日新增"
                trend={data.stats.projects.todayNew}
                icon={FolderKanban}
              />
              <StatCard
                title="数据行数"
                value={formatNumber(data.stats.data.rows)}
                subtitle="累计行数据"
                icon={Table2}
              />
              <StatCard
                title="单元格数"
                value={formatNumber(data.stats.data.cells)}
                subtitle="累计单元格"
                icon={FileText}
              />
            </div>

            {/* 用户与项目 */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    最近注册用户
                  </CardTitle>
                  <CardDescription>最新 10 位用户</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {data.recentUsers.map((user) => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium">
                            {user.name.slice(0, 2)}
                          </div>
                          <div>
                            <div className="font-medium flex items-center gap-1">
                              {user.name}
                              {user.isAdmin && <Shield className="h-3 w-3 text-primary" />}
                            </div>
                            <div className="text-xs text-muted-foreground">{user.email}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-muted-foreground">{user.projectCount} 项目</div>
                          <div className="text-xs text-muted-foreground">{formatDate(user.createdAt)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <FolderKanban className="h-4 w-4" />
                    数据量排行
                  </CardTitle>
                  <CardDescription>按行数排序 TOP 10</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {data.topProjects.map((project, index) => (
                      <div
                        key={project.id}
                        className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-5 h-5 rounded bg-muted flex items-center justify-center text-xs font-medium">
                            {index + 1}
                          </span>
                          <div>
                            <div className="font-medium">{project.name}</div>
                            <div className="text-xs text-muted-foreground">{project.owner}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-medium">{formatNumber(project.rows)} 行</div>
                          <div className="text-xs text-muted-foreground">{project.fields} 字段</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ===== 存储 Tab ===== */}
          <TabsContent value="storage" className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Database className="h-4 w-4" />
                    数据库存储
                  </CardTitle>
                  <CardDescription>PostgreSQL 存储使用情况</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-4xl font-bold text-primary mb-6">{data.storage.totalSize}</div>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="p-3 bg-muted/50 rounded-lg">
                      <div className="text-muted-foreground">字段数</div>
                      <div className="text-xl font-semibold">{formatNumber(data.stats.data.fields)}</div>
                    </div>
                    <div className="p-3 bg-muted/50 rounded-lg">
                      <div className="text-muted-foreground">历史记录</div>
                      <div className="text-xl font-semibold">{formatNumber(data.stats.data.historyEntries)}</div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">表存储详情</CardTitle>
                  <CardDescription>各数据表占用空间</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {data.storage.tables.map((table) => (
                      <div
                        key={table.name}
                        className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                      >
                        <span className="font-mono text-muted-foreground">{table.name}</span>
                        <div className="flex items-center gap-4">
                          <span className="text-muted-foreground">{formatNumber(table.rows)} 行</span>
                          <span className="font-medium w-20 text-right">{table.size}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ===== 用户分析 Tab ===== */}
          <TabsContent value="analytics" className="space-y-6">
            {/* 重点关注项目 */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Star className="h-4 w-4 text-yellow-500" />
                  重点关注项目
                </CardTitle>
                <CardDescription>多人协作 + 高活跃度的项目（按活跃度评分排序）</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {data.userAnalytics.focusProjects.length === 0 ? (
                    <div className="text-center text-muted-foreground py-8">暂无多人协作项目</div>
                  ) : (
                    data.userAnalytics.focusProjects.map((project, index) => (
                      <div key={project.id} className="p-4 border rounded-lg hover:bg-muted/30 transition-colors">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-white text-sm font-bold">
                              {index + 1}
                            </div>
                            <div>
                              <div className="font-semibold flex items-center gap-2">
                                {project.name}
                                <Badge variant="secondary" className="text-xs">
                                  <Flame className="h-3 w-3 mr-1" />
                                  活跃度 {project.activityScore}
                                </Badge>
                              </div>
                              <div className="text-sm text-muted-foreground">所有者: {project.owner}</div>
                            </div>
                          </div>
                          <div className="text-right text-sm">
                            <div className="text-muted-foreground">
                              <Clock className="h-3 w-3 inline mr-1" />
                              {formatRelativeTime(project.updatedAt)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-4 text-sm">
                          <div className="flex items-center gap-1">
                            <Users className="h-4 w-4 text-blue-500" />
                            <span>{project.memberCount} 人协作</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Table2 className="h-4 w-4 text-green-500" />
                            <span>{formatNumber(project.rows)} 行</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <FileText className="h-4 w-4 text-purple-500" />
                            <span>{project.fields} 字段</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Edit3 className="h-4 w-4 text-orange-500" />
                            <span>{project.historyCount} 次编辑</span>
                          </div>
                        </div>
                        {project.members.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {project.members.slice(0, 5).map((m, i) => (
                              <Badge key={i} variant="outline" className="text-xs">
                                {m.name} ({m.role})
                              </Badge>
                            ))}
                            {project.members.length > 5 && (
                              <Badge variant="outline" className="text-xs">
                                +{project.members.length - 5}
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 最近活跃项目 + 本周活跃用户 */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clock className="h-4 w-4" />
                    最近活跃项目
                  </CardTitle>
                  <CardDescription>按最后更新时间排序</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {data.userAnalytics.recentActiveProjects.map((project) => (
                      <div
                        key={project.id}
                        className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                      >
                        <div>
                          <div className="font-medium">{project.name}</div>
                          <div className="text-xs text-muted-foreground">{project.owner}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-muted-foreground">{formatRelativeTime(project.updatedAt)}</div>
                          <div className="text-xs text-muted-foreground">
                            {project.rows} 行 · {project.historyCount} 次编辑
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <UserCheck className="h-4 w-4" />
                    本周活跃用户
                  </CardTitle>
                  <CardDescription>近 7 天有编辑记录的用户</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {data.userAnalytics.weeklyActiveUsers.length === 0 ? (
                      <div className="text-center text-muted-foreground py-4">本周暂无活跃用户</div>
                    ) : (
                      data.userAnalytics.weeklyActiveUsers.map((user, index) => (
                        <div
                          key={user.userId}
                          className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded bg-green-100 text-green-700 flex items-center justify-center text-xs font-medium">
                              {index + 1}
                            </span>
                            <div>
                              <div className="font-medium">{user.name}</div>
                              <div className="text-xs text-muted-foreground">{user.email}</div>
                            </div>
                          </div>
                          <Badge variant="secondary">{user.editCount} 次编辑</Badge>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* 用户贡献排行 + 操作类型分布 */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    用户贡献排行
                  </CardTitle>
                  <CardDescription>按总编辑次数排序</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {data.userAnalytics.userContributions.map((user, index) => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-5 h-5 rounded flex items-center justify-center text-xs font-medium ${
                              index < 3 ? 'bg-yellow-100 text-yellow-700' : 'bg-muted'
                            }`}
                          >
                            {index + 1}
                          </span>
                          <div>
                            <div className="font-medium">{user.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {user.ownedProjects} 个项目 · 参与 {user.joinedProjects} 个
                            </div>
                          </div>
                        </div>
                        <Badge>{user.totalEdits} 次操作</Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Activity className="h-4 w-4" />
                    本周操作分布
                  </CardTitle>
                  <CardDescription>近 7 天各类操作统计</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {data.userAnalytics.actionTypeDistribution.length === 0 ? (
                      <div className="text-center text-muted-foreground py-4">本周暂无操作记录</div>
                    ) : (
                      data.userAnalytics.actionTypeDistribution.map((action) => {
                        const total = data.userAnalytics.actionTypeDistribution.reduce((sum, a) => sum + a.count, 0);
                        const percentage = total > 0 ? Math.round((action.count / total) * 100) : 0;
                        return (
                          <div key={action.actionType} className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span>{ACTION_TYPE_LABELS[action.actionType] || action.actionType}</span>
                              <span className="text-muted-foreground">
                                {action.count} 次 ({percentage}%)
                              </span>
                            </div>
                            <div className="h-2 bg-muted rounded-full overflow-hidden">
                              <div
                                className="h-full bg-primary rounded-full transition-[width]"
                                style={{ width: `${percentage}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </main>

      {/* 用户明细 Dialog */}
      <Dialog open={userDialogOpen} onOpenChange={setUserDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              用户明细
              <Badge variant="secondary" className="ml-2">
                {data?.allUsers?.length || 0} 人
              </Badge>
            </DialogTitle>
            <DialogDescription>所有注册用户及其活跃度统计</DialogDescription>
          </DialogHeader>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="搜索用户名或邮箱..."
              value={userSearchQuery}
              onChange={(e) => setUserSearchQuery(e.target.value)}
              className="pl-9 pr-9"
            />
            {userSearchQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setUserSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 用户列表 */}
          <div className="flex-1 overflow-y-auto mt-4">
            <div className="rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 sticky top-0">
                  <tr>
                    <th className="text-left py-3 px-4 font-medium">用户</th>
                    <th className="text-center py-3 px-2 font-medium">角色</th>
                    <th className="text-center py-3 px-2 font-medium">创建项目</th>
                    <th className="text-center py-3 px-2 font-medium">参与项目</th>
                    <th className="text-center py-3 px-2 font-medium">编辑次数</th>
                    <th className="text-left py-3 px-4 font-medium">注册时间</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.allUsers || [])
                    .filter((user) => {
                      if (!userSearchQuery) return true;
                      const q = userSearchQuery.toLowerCase();
                      return user.name.toLowerCase().includes(q) || user.email.toLowerCase().includes(q);
                    })
                    .map((user, idx) => (
                      <tr key={user.id} className={idx % 2 === 0 ? 'bg-background' : 'bg-muted/20'}>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium shrink-0">
                              {user.name.slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium truncate">{user.name}</div>
                              <div className="text-xs text-muted-foreground truncate">{user.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="text-center py-3 px-2">
                          {user.isAdmin ? (
                            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">管理员</Badge>
                          ) : (
                            <Badge variant="outline">用户</Badge>
                          )}
                        </td>
                        <td className="text-center py-3 px-2 font-mono">{user.ownedProjects}</td>
                        <td className="text-center py-3 px-2 font-mono">{user.joinedProjects}</td>
                        <td className="text-center py-3 px-2">
                          <span className={`font-mono ${user.totalEdits > 100 ? 'text-green-600 font-semibold' : ''}`}>
                            {user.totalEdits}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground text-xs">
                          {new Date(user.createdAt).toLocaleDateString('zh-CN', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {data?.allUsers?.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">暂无用户数据</div>
              )}
              {userSearchQuery &&
                (data?.allUsers || []).filter((u) => {
                  const q = userSearchQuery.toLowerCase();
                  return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                }).length === 0 && <div className="text-center py-8 text-muted-foreground">未找到匹配的用户</div>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
