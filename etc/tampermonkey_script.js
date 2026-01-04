// ==UserScript==
// @name         MiniMax API Bridge (Model Selection Support)
// @namespace    http://tampermonkey.net/
// @version      3.2
// @description  支持 OpenAI voice 参数映射到海螺音色搜索切换
// @match        https://www.minimaxi.com/audio*
// @match        https://hailuoai.com/v/*
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  const WS_URL = "ws://localhost:5105";
  let socket;

  // --- 核心逻辑：音色选择切换 ---
  async function selectVoice(targetVoiceName) {
    console.log(`[API Bridge] 目标音色: ${targetVoiceName}`);

    // 1. 判断当前音色是否匹配
    const currentVoiceEl = document.querySelector(
      ".selected-voice-icon .truncate"
    );
    if (currentVoiceEl && currentVoiceEl.innerText.trim() === targetVoiceName) {
      console.log("[API Bridge] 当前音色匹配，跳过切换。");
      return;
    }

    // 2. 点击打开音色库
    const trigger = document.querySelector(".selected-voice-icon");
    if (!trigger) throw new Error("未找到音色选择器");
    trigger.click();

    // 等待弹窗加载
    await new Promise((r) => setTimeout(r, 1200));

    // 3. 搜索音色
    const searchInput = document.querySelector(
      'input[placeholder="搜索语音库"]'
    );
    if (searchInput) {
      console.log("[API Bridge] 正在搜索音色...");
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
      ).set;
      setter.call(searchInput, targetVoiceName);
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));

      // 模拟按下回车
      searchInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          keyCode: 13,
          bubbles: true,
        })
      );
      await new Promise((r) => setTimeout(r, 1500)); // 等待搜索结果
    }

    // 4. 点击“选择”按钮
    const section = document
      .querySelector(".voice-selection-tab")
      ?.closest("section");
    if (section) {
      const allClickables = section.querySelectorAll(".cursor-pointer");
      const firstSelectBtn = Array.from(allClickables).find(
        (el) => el.textContent.trim() === "选择"
      );

      if (firstSelectBtn) {
        firstSelectBtn.click();
        console.log("[API Bridge] ✅ 已点击'选择'按钮");
        await new Promise((r) => setTimeout(r, 800)); // 等待弹窗关闭
        return;
      }
    }

    // 5. 如果未找到选择按钮（可能已选中或不存在），尝试点击关闭/遮罩
    console.log("[API Bridge] 未找到选择按钮，尝试通过 SVG 遮罩关闭弹窗...");
    const closeBtn = document
      .querySelector("[role=dialog]")
      ?.querySelector('[mask="url(#mask0_237_9387)"]');
    if (closeBtn) {
      closeBtn.dispatchEvent(
        new MouseEvent("click", {
          view: window,
          bubbles: true,
          cancelable: true,
        })
      );
    }
  }

  // --- 修改任务执行函数 ---
  async function executeTask(requestId, text, voiceName) {
    try {
      // 第一步：先选模型/音色
      await selectVoice(voiceName);

      // 第二步：原本的填字与生成逻辑
      const textarea = document.querySelector(
        'textarea[placeholder*="在此处开始输入文字"]'
      );
      const buttons = Array.from(document.querySelectorAll("button"));
      const generateBtn = buttons.find((btn) =>
        btn.innerText.includes("生成音频")
      );

      if (!textarea || !generateBtn) throw new Error("页面元素缺失");

      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value"
      ).set;
      setter.call(textarea, text);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));

      await new Promise((r) => setTimeout(r, 800));
      generateBtn.click();

      await new Promise((r) => setTimeout(r, 2000));
      // 监控生成结束 (复用之前的逻辑)
      await new Promise((resolve) => {
        const timer = setInterval(() => {
          const b = Array.from(document.querySelectorAll("button")).find((x) =>
            x.innerText.includes("生成")
          );
          const isBusy =
            b &&
            (b.innerText.includes("生成中") ||
              b.innerText.includes("停止生成") ||
              b.disabled);
          if (!isBusy) {
            clearInterval(timer);
            resolve();
          }
        }, 1000);
      });

      // 第三步：抓取结果 (复用 V3.1 逻辑)
      const audioUrl = await getLatestAudioUrl(text);
      socket.send(
        JSON.stringify({ request_id: requestId, type: "result", url: audioUrl })
      );
    } catch (err) {
      socket.send(
        JSON.stringify({ request_id: requestId, error: err.message })
      );
    }
  }

  // 辅助函数：获取最新 URL (同 V3.1)
  async function getLatestAudioUrl(targetText) {
    const token = localStorage.getItem("_token");

    // 1. 从 Local Storage 获取身份信息
    const uuid = localStorage.getItem("UNIQUE_USER_ID") || "";
    let deviceId = "463904963277488132"; // 默认兜底
    try {
      const hwInfo = JSON.parse(
        localStorage.getItem("USER_HARD_WARE_INFO") || "{}"
      );
      if (hwInfo.device_id) deviceId = hwInfo.device_id;
    } catch (e) {}

    // 2. 构造完整的查询参数
    const params = new URLSearchParams({
      page: "1",
      page_size: "20",
      device_platform: "web",
      app_id: "3001",
      version_code: "22201",
      biz_id: "1",
      uuid: uuid,
      lang: "zh-Hans",
      device_id: deviceId,
      os_name: "Windows",
      browser_name: "chrome",
      device_memory: navigator.deviceMemory || "8",
      cpu_core_num: navigator.hardwareConcurrency || "8",
      browser_language: navigator.language || "zh-CN",
      browser_platform: navigator.platform || "Win32",
      screen_width: window.screen.width.toString(),
      screen_height: window.screen.height.toString(),
      unix: Date.now().toString(),
    });

    const url = `https://www.minimaxi.com/v1/api/audio/history_list?${params.toString()}`;

    console.log("[API Bridge] 正在发送完整参数请求:", url);

    // 3. 执行轮询
    for (let i = 0; i < 15; i++) {
      try {
        const resp = await fetch(url, {
          headers: {
            token: token,
            accept: "application/json, text/plain, */*",
            "cache-control": "no-cache",
            pragma: "no-cache",
          },
          method: "GET",
        });
        const json = await resp.json();

        // 确保数据结构存在
        if (json?.data?.audio_list?.length > 0) {
          const latest = json.data.audio_list[0];
          // 校验文本匹配度 (取前10个字防止特殊字符不匹配)
          if (latest.text.includes(targetText.substring(0, 10))) {
            if (latest.audio_url) {
              return latest.audio_url;
            }
          }
        }
      } catch (e) {
        console.error("[API Bridge] 轮询接口失败:", e);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    return null;
  }

  function connect() {
    socket = new WebSocket(WS_URL);
    socket.onmessage = async (e) => {
      const msg = JSON.parse(e.data);
      if (msg.text) await executeTask(msg.request_id, msg.text, msg.voice_name);
    };
    socket.onclose = () => setTimeout(connect, 5000);
  }
  connect();
})();
