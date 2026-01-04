import { NextRequest } from 'next/server'
import { projectEventBus } from '@/lib/serverEvents'
import { getAuthenticatedUserId } from '@/lib/auth'

export const runtime = 'nodejs'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params
  // EventSource 无法发送自定义 header，所以优先从 URL query 获取 userId
  // 同时支持 JWT Authorization header 认证
  const { searchParams } = new URL(request.url)
  const userId = searchParams.get('userId') || getAuthenticatedUserId(request)
  if (!userId) {
    return new Response('Unauthorized', { status: 401 })
  }

  // 用于跟踪连接状态和清理资源
  let isClosed = false
  let heartbeatInterval: ReturnType<typeof setInterval> | null = null
  let unsubscribeFn: (() => void) | null = null

  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder()
      
      const send = (data: unknown) => {
        // 检查连接是否已关闭，避免向已关闭的 controller 写入
        if (isClosed) return
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch {
          // Controller 已关闭，标记并清理
          isClosed = true
          cleanup()
        }
      }

      const cleanup = () => {
        if (heartbeatInterval) {
          clearInterval(heartbeatInterval)
          heartbeatInterval = null
        }
        if (unsubscribeFn) {
          unsubscribeFn()
          unsubscribeFn = null
        }
      }

      // 初始握手
      send({ type: 'connected', payload: { projectId } })

      unsubscribeFn = projectEventBus.subscribe(projectId, (evt) => {
        send(evt)
      })

      heartbeatInterval = setInterval(() => {
        send({ type: 'ping', payload: Date.now() })
      }, 15000)

      try {
        controller.enqueue(enc.encode('retry: 5000\n\n'))
      } catch {
        isClosed = true
        cleanup()
      }
    },
    cancel() {
      // 客户端断开连接时调用
      isClosed = true
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval)
        heartbeatInterval = null
      }
      if (unsubscribeFn) {
        unsubscribeFn()
        unsubscribeFn = null
      }
    }
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}
