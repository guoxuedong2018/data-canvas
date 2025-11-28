import { NextRequest } from 'next/server'
import { projectEventBus } from '@/lib/serverEvents'

export const runtime = 'nodejs'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params
  const userId = request.headers.get('x-user-id')
  if (!userId) {
    return new Response('Unauthorized', { status: 401 })
  }

  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder()
      const send = (data: any) => {
        controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      // 初始握手
      send({ type: 'connected', payload: { projectId } })

      const unsubscribe = projectEventBus.subscribe(projectId, (evt) => {
        send(evt)
      })

      const heartbeat = setInterval(() => {
        send({ type: 'ping', payload: Date.now() })
      }, 15000)

      controller.enqueue(enc.encode('retry: 5000\n\n'))

      // 关闭时清理
      const close = () => {
        clearInterval(heartbeat)
        unsubscribe()
        controller.close()
      }

      // Next.js 会在连接关闭时调用 cancel
      ;(controller as any).close = close
    },
    cancel() {}
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}
