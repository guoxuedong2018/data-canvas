# -*- coding: utf-8 -*-
"""
Python Executor Service - FastAPI 轻量服务

提供 HTTP API 接口执行 Python 代码，消除 Node.js 中的 child_process 依赖。
生产部署使用独立容器，仅通过专用网络向 App 提供 8000 端口服务。

启动方式:
    uvicorn main:app --host 0.0.0.0 --port 8000

或开发模式:
    uvicorn main:app --host 0.0.0.0 --port 8000 --reload
"""

import os
import json
import asyncio
from typing import List, Dict, Any, Optional
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from executor import execute_python_code, validate_code
from service_auth import executor_token_configured, verify_executor_token

# ============== FastAPI 应用 ==============

app = FastAPI(
    title="Python Executor Service",
    description="安全的 Python 代码执行服务",
    version="1.0.0",
)


# ============== 请求/响应模型 ==============

class InputVariable(BaseModel):
    name: str
    fieldId: str


class ExecuteRequest(BaseModel):
    """执行请求"""
    code: str
    inputVariables: List[InputVariable] = []
    rowsData: List[Dict[str, Any]]
    timeout: int = 30
    stream: bool = False


class ExecuteResult(BaseModel):
    """单行执行结果"""
    rowId: str
    success: bool
    output: Optional[str] = None
    error: Optional[str] = None


class ExecuteResponse(BaseModel):
    """执行响应"""
    results: List[ExecuteResult]


class ValidateRequest(BaseModel):
    """代码验证请求"""
    code: str


class ValidateResponse(BaseModel):
    """代码验证响应"""
    valid: bool
    error: Optional[str] = None


# ============== 辅助函数 ==============

def build_input_data(row_data: Dict[str, Any], input_variables: List[InputVariable]) -> Dict[str, Any]:
    """构建 main 函数的输入数据"""
    input_data = {}
    for var in input_variables:
        input_data[var.name] = row_data.get(var.fieldId, '')
    return input_data


def format_sse(event_type: str, data: Dict[str, Any]) -> str:
    """格式化 SSE 事件"""
    return f"data: {json.dumps({'type': event_type, 'data': data}, ensure_ascii=False)}\n\n"


# ============== API 端点 ==============

def require_executor_token(authorization: Optional[str] = Header(default=None)):
    if not executor_token_configured():
        raise HTTPException(status_code=503, detail='PYTHON_EXECUTOR_TOKEN is not configured')
    if not verify_executor_token(authorization):
        raise HTTPException(status_code=401, detail='Invalid executor credentials')


@app.get("/health")
async def health_check():
    """健康检查"""
    return {"status": "ok", "service": "python-executor"}


@app.post("/validate", response_model=ValidateResponse, dependencies=[Depends(require_executor_token)])
async def validate_python_code(request: ValidateRequest):
    """验证 Python 代码安全性"""
    valid, error = validate_code(request.code)
    return ValidateResponse(valid=valid, error=error)


@app.post("/execute", dependencies=[Depends(require_executor_token)])
async def execute(request: ExecuteRequest):
    """
    执行 Python 代码
    
    支持两种模式:
    - stream=false: 返回 JSON 响应
    - stream=true: 返回 SSE 流式响应
    """
    
    try:
        # 流式模式
        if request.stream:
            return StreamingResponse(
                stream_execute(request),
                media_type="text/event-stream",
                headers={
                    "Cache-Control": "no-cache",
                    "Connection": "keep-alive",
                }
            )
        
        # 非流式模式
        results = []
        for row in request.rowsData:
            row_id = row.get('id', '')
            input_data = build_input_data(row.get('data', {}), request.inputVariables)
            
            result = await asyncio.to_thread(
                execute_python_code, request.code, input_data, request.timeout
            )
            
            results.append(ExecuteResult(
                rowId=row_id,
                success=result.get('success', False),
                output=result.get('output'),
                error=result.get('error'),
            ))
        
        # 兼容 Pydantic v1 (.dict()) 和 v2 (.model_dump())
        def to_dict(obj):
            if hasattr(obj, 'model_dump'):
                return obj.model_dump()
            return obj.dict()
        
        return {"results": [to_dict(r) for r in results]}
    except Exception as e:
        import traceback
        error_detail = traceback.format_exc()
        print(f"[ERROR] Execute failed: {error_detail}")
        raise HTTPException(status_code=500, detail='Python 执行失败') from e


async def stream_execute(request: ExecuteRequest):
    """流式执行生成器"""
    
    total = len(request.rowsData)
    completed = 0
    failed = 0
    
    # 发送开始事件
    yield format_sse("start", {"totalRows": total})
    
    for index, row in enumerate(request.rowsData):
        row_id = row.get('id', '')
        
        # 发送行开始事件
        yield format_sse("row_start", {"rowId": row_id, "index": index})
        
        # 构建输入数据
        input_data = build_input_data(row.get('data', {}), request.inputVariables)
        
        # 执行代码（在线程池中运行以避免阻塞）
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None,
            execute_python_code,
            request.code,
            input_data,
            request.timeout
        )
        
        if result.get('success'):
            completed += 1
            yield format_sse("row_complete", {
                "rowId": row_id,
                "index": index,
                "output": result.get('output'),
                "completed": completed,
                "failed": failed,
                "processed": completed + failed,
                "total": total,
            })
        else:
            failed += 1
            yield format_sse("row_error", {
                "rowId": row_id,
                "index": index,
                "error": result.get('error'),
                "completed": completed,
                "failed": failed,
                "processed": completed + failed,
                "total": total,
            })
    
    # 发送完成事件
    yield format_sse("complete", {
        "completed": completed,
        "failed": failed,
        "total": total,
    })


@app.get("/")
async def root():
    """API 文档入口"""
    return {
        "name": "Python Executor Service",
        "version": "1.0.0",
        "description": "安全的 Python 代码执行服务",
        "endpoints": {
            "GET /health": "健康检查",
            "POST /validate": "验证 Python 代码安全性",
            "POST /execute": "执行 Python 代码",
        },
        "functionFormat": {
            "signature": "def main(input: Dict[str, Any]) -> Dict[str, Any]",
            "inputDescription": "input 字典包含所有配置的输入变量",
            "outputDescription": "返回字典需包含 result 字段作为输出",
        },
        "example": '''from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    text = input.get("text", "")
    result = f"文本长度: {len(text)}"
    return {"result": result}''',
    }


# ============== 启动入口 ==============

if __name__ == "__main__":
    import uvicorn
    
    port = int(os.environ.get("PYTHON_EXECUTOR_PORT", "8000"))
    host = os.environ.get("PYTHON_EXECUTOR_HOST", "127.0.0.1")
    
    print(f"Starting Python Executor Service on {host}:{port}")
    uvicorn.run(app, host=host, port=port)
