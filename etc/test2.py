import requests
# 专业女主持
# 抒情男声
# 电台男主播
# 阅历姐姐
# 嚣张小姐
# 傲娇御姐
# 甜美女声
def call_tts(text, voice_name, filename):
    url = "http://localhost:9000/v1/audio/speech"
    headers = {
        "Authorization": "Bearer sk-hailuo-bridge-888",
        "Content-Type": "application/json"
    }
    data = {
        "input": text,
        "voice": voice_name,  # <--- 这里直接传中文名
        "model": "tts-1"      # model 参数在此脚本中不生效，仅为符合格式
    }

    print(f"请求音色: {voice_name} | 内容: {text[:15]}...")
    response = requests.post(url, json=data, headers=headers)

    if response.status_code == 200:
        with open(filename, "wb") as f:
            f.write(response.content)
        print(f"成功保存到 {filename}")
    else:
        print(f"失败: {response.json()}")

if __name__ == "__main__":
    # 测试 1: 使用 嚣张小姐
    call_tts("你好，我是嚣张小姐，现在的模型是我自己选的。", "嚣张小姐", "test_1.mp3")
    
    # 注意：受 60s 冷却限制，下个请求需要等待