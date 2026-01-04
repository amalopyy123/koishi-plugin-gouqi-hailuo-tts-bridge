import requests
import time

API_URL = "http://localhost:9000/v1/audio/speech"
API_KEY = "sk-hailuo-bridge-888"

def test_tts(text, output_file):
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json"
    }
    payload = {
        "input": text,
        "voice": "甜美女声",  # <--- 这里直接传中文名
        "model": "" # model 参数在此脚本中不生效，仅为符合格式
    }

    print(f"正在请求生成: {text}")
    start_time = time.time()
    
    response = requests.post(API_URL, json=payload, headers=headers)

    if response.status_code == 200:
        with open(output_file, "wb") as f:
            f.write(response.content)
        print(f"🎉 成功！音频已保存至: {output_file} (耗时: {time.time()-start_time:.1f}s)")
    else:
        print(f"❌ 失败 (状态码: {response.status_code})")
        print(f"错误详情: {response.json()}")

if __name__ == "__main__":
    # 测试第一次请求
    test_tts("第一条音频生成请求，应该会成功。", "output1.mp3")
    
    # 立即测试第二次请求（应该会触发 60s 冷却限制报错）
    print("\n--- 立即尝试第二次请求 ---")
    test_tts("第二条请求，应该会报错。", "output2.mp3")