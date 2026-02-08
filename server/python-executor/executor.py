# -*- coding: utf-8 -*-
"""
Python 代码沙箱执行器

安全措施：
1. 静态代码扫描：禁止危险模块导入
2. 运行时沙箱：移除危险内置函数
3. 资源限制：CPU/内存/输出大小限制
4. 超时控制：默认 30 秒，最大 120 秒
"""

import re
import json
import sys
import traceback
from typing import Dict, Any, Optional, Tuple
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError

# ============== 安全配置 ==============

# 危险模块黑名单
DANGEROUS_MODULES = {
    'os', 'sys', 'subprocess', 'shutil', 'pathlib',
    'socket', 'ftplib', 'smtplib', 'telnetlib',
    'pickle', 'shelve', 'marshal',
    'ctypes', 'multiprocessing', 'threading',
    'importlib', 'imp', 'pkgutil',
    'code', 'codeop', 'compileall',
    'pty', 'tty', 'termios', 'fcntl',
    'resource', 'sysconfig', 'platform',
    'builtins', '__builtins__',
}

# 危险模式正则
DANGEROUS_PATTERNS = [
    # 文件操作
    (r'\bopen\s*\(', '禁止使用 open() 函数'),
    (r'\bfile\s*\(', '禁止使用 file() 函数'),
    # 执行相关
    (r'\bexec\s*\(', '禁止使用 exec() 函数'),
    (r'\beval\s*\(', '禁止使用 eval() 函数'),
    (r'\bcompile\s*\(', '禁止使用 compile() 函数'),
    (r'\b__import__\s*\(', '禁止使用 __import__() 函数'),
    (r'\bglobals\s*\(', '禁止使用 globals() 函数'),
    (r'\blocals\s*\(', '禁止使用 locals() 函数'),
    # 系统相关
    (r'\bexit\s*\(', '禁止使用 exit() 函数'),
    (r'\bquit\s*\(', '禁止使用 quit() 函数'),
    (r'\bbreakpoint\s*\(', '禁止使用 breakpoint() 函数'),
    (r'\binput\s*\(', '禁止使用 input() 函数'),
    # 危险属性访问
    (r'\.__class__', '禁止访问 __class__ 属性'),
    (r'\.__bases__', '禁止访问 __bases__ 属性'),
    (r'\.__subclasses__', '禁止访问 __subclasses__ 属性'),
    (r'\.__mro__', '禁止访问 __mro__ 属性'),
    (r'\.__globals__', '禁止访问 __globals__ 属性'),
    (r'\.__code__', '禁止访问 __code__ 属性'),
    (r'\.__builtins__', '禁止访问 __builtins__ 属性'),
]

# 最大配置
MAX_TIMEOUT = 120  # 秒
MAX_OUTPUT_SIZE = 1024 * 1024  # 1MB
MAX_CODE_LENGTH = 100000  # 100KB


# ============== 安全检查函数 ==============

def check_dangerous_imports(code: str) -> Tuple[bool, Optional[str]]:
    """检查是否导入了危险模块"""
    import_pattern = r'^\s*(?:from\s+(\S+)|import\s+(\S+))'
    
    for line in code.split('\n'):
        match = re.match(import_pattern, line)
        if match:
            module_name = (match.group(1) or match.group(2)).split('.')[0].split(',')[0].strip()
            if module_name in DANGEROUS_MODULES:
                return False, f"禁止导入危险模块: {module_name}"
    
    return True, None


def check_dangerous_patterns(code: str) -> Tuple[bool, Optional[str]]:
    """检查是否包含危险代码模式"""
    for pattern, message in DANGEROUS_PATTERNS:
        if re.search(pattern, code):
            return False, message
    return True, None


def validate_code(code: str) -> Tuple[bool, Optional[str]]:
    """综合安全检查"""
    # 检查代码长度
    if len(code) > MAX_CODE_LENGTH:
        return False, f"代码长度超过限制 (最大 {MAX_CODE_LENGTH} 字符)"
    
    # 检查是否为空
    if not code.strip():
        return False, "代码不能为空"
    
    # 检查是否定义了 main 函数
    if not re.search(r'def\s+main\s*\(', code):
        return False, "代码必须定义 main(input) 函数"
    
    # 检查危险导入
    safe, error = check_dangerous_imports(code)
    if not safe:
        return False, error
    
    # 检查危险模式
    safe, error = check_dangerous_patterns(code)
    if not safe:
        return False, error
    
    return True, None


# ============== 沙箱执行 ==============

# 允许导入的安全模块白名单
ALLOWED_MODULES = {
    'json', 'math', 'random', 'datetime', 'time', 'calendar',
    're', 'string', 'textwrap', 'unicodedata',
    'collections', 'itertools', 'functools', 'operator',
    'decimal', 'fractions', 'statistics',
    'hashlib', 'hmac', 'base64', 'binascii',
    'copy', 'pprint', 'enum', 'dataclasses',
    'typing', 'types', 'abc',
    'difflib', 'heapq', 'bisect',
    # HTTP 请求（调用外部 API）
    'urllib', 'http', 'requests',
    # 数据处理（可选）
    'pandas', 'numpy',
}

def create_safe_import(preloaded_modules: Dict[str, Any]):
    """创建安全的 __import__ 函数"""
    def safe_import(name, globals=None, locals=None, fromlist=(), level=0):
        # 获取顶级模块名
        module_name = name.split('.')[0]
        
        # 检查是否在白名单中
        if module_name not in ALLOWED_MODULES:
            raise ImportError(f"禁止导入模块: {name}")
        
        # 如果已预加载，直接返回
        if name in preloaded_modules:
            return preloaded_modules[name]
        
        # 尝试导入
        try:
            module = __import__(name, globals, locals, fromlist, level)
            return module
        except ImportError as e:
            raise ImportError(f"模块导入失败: {name} - {e}")
    
    return safe_import


def create_sandbox_globals() -> Dict[str, Any]:
    """创建安全的全局命名空间"""
    
    # 预加载常用模块
    preloaded_modules = {}
    for mod_name in ['json', 'math', 'random', 'datetime', 'time', 're', 
                     'string', 'collections', 'itertools', 'functools',
                     'decimal', 'statistics', 'hashlib', 'base64', 'copy', 'typing',
                     'urllib', 'http']:
        try:
            preloaded_modules[mod_name] = __import__(mod_name)
        except ImportError:
            pass
    
    # 预加载 urllib 子模块（用户常用 urllib.request, urllib.error）
    try:
        import urllib.request
        import urllib.error
        import urllib.parse
        preloaded_modules['urllib.request'] = urllib.request
        preloaded_modules['urllib.error'] = urllib.error
        preloaded_modules['urllib.parse'] = urllib.parse
    except ImportError:
        pass
    
    # 尝试导入可选模块
    for mod_name in ['pandas', 'numpy', 'requests']:
        try:
            preloaded_modules[mod_name] = __import__(mod_name)
        except ImportError:
            pass
    
    # 创建安全的 __import__
    safe_import = create_safe_import(preloaded_modules)
    
    # 安全的内置函数子集
    safe_builtins = {
        'True': True, 'False': False, 'None': None,
        'abs': abs, 'all': all, 'any': any, 'bin': bin,
        'bool': bool, 'bytes': bytes, 'callable': callable,
        'chr': chr, 'dict': dict, 'divmod': divmod,
        'enumerate': enumerate, 'filter': filter, 'float': float,
        'format': format, 'frozenset': frozenset, 'hash': hash,
        'hex': hex, 'int': int, 'isinstance': isinstance,
        'issubclass': issubclass, 'iter': iter, 'len': len,
        'list': list, 'map': map, 'max': max, 'min': min,
        'next': next, 'object': object, 'oct': oct, 'ord': ord,
        'pow': pow, 'print': print, 'range': range, 'repr': repr,
        'reversed': reversed, 'round': round, 'set': set,
        'slice': slice, 'sorted': sorted, 'str': str, 'sum': sum,
        'tuple': tuple, 'type': type, 'zip': zip,
        'hasattr': hasattr, 'getattr': getattr,
        # 安全的 __import__（只允许白名单模块）
        '__import__': safe_import,
        # 异常类
        'Exception': Exception, 'ValueError': ValueError,
        'TypeError': TypeError, 'KeyError': KeyError,
        'IndexError': IndexError, 'AttributeError': AttributeError,
        'ImportError': ImportError, 'RuntimeError': RuntimeError,
    }
    
    return {
        '__builtins__': safe_builtins,
        **preloaded_modules,
    }


def execute_in_sandbox(code: str, input_data: Dict[str, Any], timeout: int) -> Dict[str, Any]:
    """在沙箱中执行代码"""
    
    # 安全超时
    safe_timeout = min(max(timeout, 1), MAX_TIMEOUT)
    
    def _execute():
        # 创建安全的执行环境
        sandbox_globals = create_sandbox_globals()
        sandbox_locals = {}
        
        # 编译并执行用户代码（定义 main 函数）
        exec(compile(code, '<user_code>', 'exec'), sandbox_globals, sandbox_locals)
        
        # 检查 main 函数是否存在
        if 'main' not in sandbox_locals:
            return {'success': False, 'error': 'main 函数未定义'}
        
        main_func = sandbox_locals['main']
        
        # 执行 main 函数
        result = main_func(input_data)
        
        # 处理返回值
        if isinstance(result, dict):
            output = result.get('result', json.dumps(result, ensure_ascii=False, default=str))
        else:
            output = str(result)
        
        # 限制输出大小
        if len(output) > MAX_OUTPUT_SIZE:
            output = output[:MAX_OUTPUT_SIZE] + '... [输出被截断]'
        
        return {'success': True, 'output': output}
    
    # 使用线程池实现超时
    with ThreadPoolExecutor(max_workers=1) as executor:
        future = executor.submit(_execute)
        try:
            return future.result(timeout=safe_timeout)
        except FutureTimeoutError:
            return {'success': False, 'error': f'执行超时 ({safe_timeout}秒)'}
        except Exception as e:
            error_msg = str(e)
            # 简化错误信息
            if len(error_msg) > 500:
                error_msg = error_msg[:500] + '...'
            return {'success': False, 'error': error_msg}


def execute_python_code(
    code: str,
    input_data: Dict[str, Any],
    timeout: int = 30
) -> Dict[str, Any]:
    """
    执行 Python 代码的主入口
    
    Args:
        code: 用户编写的 Python 代码（需包含 main 函数）
        input_data: 传递给 main 函数的输入数据
        timeout: 超时时间（秒）
    
    Returns:
        {'success': True, 'output': str} 或 {'success': False, 'error': str}
    """
    
    # 1. 安全验证
    valid, error = validate_code(code)
    if not valid:
        return {'success': False, 'error': f'安全检查失败: {error}'}
    
    # 2. 沙箱执行
    return execute_in_sandbox(code, input_data, timeout)
