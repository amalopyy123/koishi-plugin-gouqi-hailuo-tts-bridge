import asyncio
import json
import uuid
import time
import requests
from fastapi import FastAPI, Request, Response, Header
import websockets
import uvicorn

app = FastAPI()

# --- 配置 ---
HARDCODED_API_KEY = "sk-hailuo-bridge-888" 
COOLDOWN_SECONDS = 60
last_interaction_finish_time = 0.0
browser_ws = None
pending_requests = {}
task_lock = asyncio.Lock() 

def openai_error(message: str, error_type: str = "rate_limit_error", code: str = "429"):
    return {
        "error": {
            "message": message,
            "type": error_type,
            "param": None,
            "code": code
        }
    }

@app.post("/v1/audio/speech")
async def text_to_speech(request: Request, authorization: str = Header(None)):
    global browser_ws, last_interaction_finish_time

    # 1. 验证 Bearer Token
    if not authorization or authorization != f"Bearer {HARDCODED_API_KEY}":
        return Response(content=json.dumps(openai_error("Invalid API Key", "auth_error", "401")), 
                        status_code=401, media_type="application/json")

    # 2. 验证冷却时间
    elapsed = time.time() - last_interaction_finish_time
    if elapsed < COOLDOWN_SECONDS:
        msg = f"Rate limit reached. Please wait {int(COOLDOWN_SECONDS - elapsed)}s."
        return Response(content=json.dumps(openai_error(msg)), 
                        status_code=429, media_type="application/json")

    # 3. 任务锁定与处理
    async with task_lock:
        body = await request.json()
        text = body.get("input")
        
        # --- 核心改动：直接获取客户端传来的 voice 字符串 ---
        # 如果客户端没传，默认设为 "专业女主持"
        target_voice = body.get("voice", "专业女主持") 
        
        if not browser_ws:
            return Response(content=json.dumps(openai_error("Browser disconnected")), status_code=503)

        request_id = str(uuid.uuid4())
        future = asyncio.get_event_loop().create_future()
        pending_requests[request_id] = future

        try:
            print(f"📥 收到请求 | 模型: {target_voice} | 内容: {text[:15]}...")
            
            # 将中文名通过 WebSocket 直接发给油猴脚本
            await browser_ws.send(json.dumps({
                "request_id": request_id, 
                "text": text,
                "voice_name": target_voice 
            }))
            
            # 等待结果（增加到120秒，因为切换模型比较慢）
            audio_url = await asyncio.wait_for(future, timeout=120.0)
            
            if not audio_url:
                raise Exception("Failed to get audio URL from browser")

            # 下载音频
            print(f"🚚 正在下载生成的音频: {audio_url}")
            audio_data = requests.get(audio_url).content
            
            # 更新成功完成的时间
            last_interaction_finish_time = time.time()
            print("✅ 任务完成。")

            return Response(content=audio_data, media_type="audio/mpeg")

        except Exception as e:
            print(f"❌ 错误: {str(e)}")
            return Response(content=json.dumps(openai_error(str(e), "internal_error", "500")), 
                            status_code=500, media_type="application/json")
        finally:
            pending_requests.pop(request_id, None)

async def ws_handler(websocket):
    global browser_ws
    browser_ws = websocket
    print("🌐 浏览器已连接")
    try:
        async for message in websocket:
            data = json.loads(message)
            rid = data.get("request_id")
            if rid in pending_requests:
                if "url" in data:
                    pending_requests[rid].set_result(data.get("url"))
                elif "error" in data:
                    pending_requests[rid].set_exception(Exception(data["error"]))
    finally:
        browser_ws = None

async def main():
    # 保持 WebSocket 端口 5105，FastAPI 端口 9000
    ws_server = websockets.serve(ws_handler, "localhost", 5105)
    config = uvicorn.Config(app, host="0.0.0.0", port=9000)
    server = uvicorn.Server(config)
    await asyncio.gather(ws_server, server.serve())

if __name__ == "__main__":
    asyncio.run(main())