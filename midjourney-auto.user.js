// ==UserScript==
// @name         MidJourney Auto Generator
// @namespace    https://github.com/clhh/the-rolling-pics
// @version      1.0.0
// @description  Auto-generate MJ prompts via AI and batch-submit to MidJourney
// @match        https://alpha.midjourney.com/*
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ===== GM API COMPATIBILITY =====
  const _GM_getValue = typeof GM_getValue !== 'undefined' ? GM_getValue : (key, def) => {
    try { const v = localStorage.getItem(key); return v !== null ? JSON.parse(v) : def; } catch { return def; }
  };
  const _GM_setValue = typeof GM_setValue !== 'undefined' ? GM_setValue : (key, val) => {
    localStorage.setItem(key, JSON.stringify(val));
  };
  const _GM_xmlhttpRequest = typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : (opts) => {
    fetch(opts.url, {
      method: opts.method || 'GET',
      headers: opts.headers || {},
      body: opts.data || undefined,
    }).then(r => r.text().then(t => opts.onload && opts.onload({ responseText: t })))
      .catch(e => opts.onerror && opts.onerror(e));
  };
  const _GM_download = typeof GM_download !== 'undefined' ? GM_download : (opts) => {
    const a = document.createElement('a');
    a.href = opts.url;
    a.download = opts.name || 'download';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (opts.onload) opts.onload();
  };

  // ===== STYLE SYSTEM PROMPT =====
  const STYLE_SYSTEM_PROMPT = `You are a MidJourney prompt expert. Generate prompts for ultra-realistic, cinematic, IMAX-quality Pandora-style alien bioluminescent forest scenes.

Core style rules:
- Ultra realistic, photorealistic, cinematic blockbuster quality (like Avatar's Pandora)
- Dreamy, romantic, mysterious, immersive atmosphere — slightly intimate but NOT horror, NOT cyberpunk neon, NOT children's fantasy
- Night scenes but NOT dark — transparent, well-lit by bioluminescent ecosystem
- Glowing plants (trees, flowers, mushrooms, vines, seeds) AND glowing creatures (jellyfish-like, floating seeds, firefly-like lights, subtle glowing animals)
- Floating luminous organisms are essential
- Light: soft cinematic glow, even light distribution, soft ambient glow, volumetric light. NO heavy shadows, NO high contrast, NO harsh lighting
- Color layering: foreground pink/magenta/soft purple-pink, midground cyan/blue/blue-cyan, background purple/deep green/cool blue, accents warm gold/warm pink. Colors must blend harmoniously — no dirty colors, no cheap neon, no oversaturation
- Physically accurate lighting, smooth gradients

Absolute constraints (MUST include as negative in every prompt):
- no cartoon, no stylized, no CGI look, no AI look, no noise, no grain, no color noise, no clutter, no oversaturation, no dirty colors, not too dark, no ordinary Earth forest

Output format:
- One prompt per line, no numbering, no bullet points
- Each prompt must be in English
- Each prompt should end with: --v 8 
- Each prompt should be unique with different compositions, perspectives, subjects, and moods
- Keep prompts concise but descriptive (1-3 sentences)`;

  // ===== STATE =====
  let state = {
    prompts: [],
    currentIndex: 0,
    isRunning: false,
    isGenerating: false,
    autoDownload: false,
    downloadedJobs: new Set(),
    theme: '',
  };

  // ===== SETTINGS (persisted) =====
  const defaults = {
    apiBaseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o',
    promptCount: 12,
    delay: 5,
    queueLimit: 10,
    downloadDelay: 1.5,
  };

  function loadSettings() {
    const saved = _GM_getValue('mj_auto_settings', null);
    return saved ? { ...defaults, ...JSON.parse(saved) } : { ...defaults };
  }

  function saveSettings(settings) {
    _GM_setValue('mj_auto_settings', JSON.stringify(settings));
  }

  let settings = loadSettings();

  // ===== UI =====
  function createPanel() {
    const panel = document.createElement('div');
    panel.id = 'mj-auto-panel';
    panel.innerHTML = `
      <style>
        #mj-auto-panel {
          position: fixed;
          top: 60px;
          right: 10px;
          width: 340px;
          max-height: calc(100vh - 80px);
          overflow-y: auto;
          background: #1a1a2e;
          color: #e0e0e0;
          border: 1px solid #333;
          border-radius: 10px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          font-size: 13px;
          z-index: 99999;
          box-shadow: 0 4px 20px rgba(0,0,0,0.5);
        }
        #mj-auto-panel .panel-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 10px 14px;
          background: #16213e;
          border-radius: 10px 10px 0 0;
          cursor: pointer;
          user-select: none;
        }
        #mj-auto-panel .panel-header h3 {
          margin: 0;
          font-size: 14px;
          color: #a78bfa;
        }
        #mj-auto-panel .panel-body {
          padding: 12px 14px;
        }
        #mj-auto-panel .panel-body.collapsed {
          display: none;
        }
        #mj-auto-panel label {
          display: block;
          margin: 8px 0 3px;
          font-size: 11px;
          color: #999;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        #mj-auto-panel input[type="text"],
        #mj-auto-panel input[type="number"],
        #mj-auto-panel input[type="password"],
        #mj-auto-panel textarea {
          width: 100%;
          padding: 6px 8px;
          background: #0f0f23;
          border: 1px solid #333;
          border-radius: 6px;
          color: #e0e0e0;
          font-size: 12px;
          box-sizing: border-box;
        }
        #mj-auto-panel textarea {
          resize: vertical;
          min-height: 60px;
        }
        #mj-auto-panel .btn {
          display: inline-block;
          padding: 7px 14px;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          font-size: 12px;
          font-weight: 600;
          margin: 4px 4px 4px 0;
          transition: opacity 0.2s;
        }
        #mj-auto-panel .btn:hover { opacity: 0.85; }
        #mj-auto-panel .btn:disabled { opacity: 0.4; cursor: not-allowed; }
        #mj-auto-panel .btn-primary { background: #7c3aed; color: #fff; }
        #mj-auto-panel .btn-success { background: #059669; color: #fff; }
        #mj-auto-panel .btn-danger { background: #dc2626; color: #fff; }
        #mj-auto-panel .btn-secondary { background: #374151; color: #e0e0e0; }
        #mj-auto-panel .section {
          border-top: 1px solid #2a2a3e;
          padding-top: 8px;
          margin-top: 8px;
        }
        #mj-auto-panel .section-title {
          font-size: 12px;
          font-weight: 600;
          color: #a78bfa;
          margin-bottom: 4px;
          cursor: pointer;
          user-select: none;
        }
        #mj-auto-panel .status-bar {
          background: #0f0f23;
          border-radius: 6px;
          padding: 8px;
          margin-top: 8px;
          font-size: 11px;
          line-height: 1.6;
        }
        #mj-auto-panel .status-bar .status-item {
          display: flex;
          justify-content: space-between;
        }
        #mj-auto-panel .prompt-list {
          max-height: 150px;
          overflow-y: auto;
          background: #0f0f23;
          border-radius: 6px;
          padding: 6px;
          margin-top: 4px;
        }
        #mj-auto-panel .prompt-item {
          display: flex;
          align-items: flex-start;
          padding: 3px 0;
          border-bottom: 1px solid #1a1a2e;
          font-size: 11px;
          line-height: 1.4;
        }
        #mj-auto-panel .prompt-item.sent { color: #059669; }
        #mj-auto-panel .prompt-item.current { color: #f59e0b; font-weight: 600; }
        #mj-auto-panel .prompt-item.pending { color: #9ca3af; }
        #mj-auto-panel .prompt-item .prompt-idx {
          min-width: 22px;
          color: #666;
          flex-shrink: 0;
        }
        #mj-auto-panel .prompt-item .prompt-text {
          flex: 1;
          word-break: break-word;
        }
        #mj-auto-panel .prompt-item .prompt-del {
          color: #666;
          cursor: pointer;
          margin-left: 4px;
          flex-shrink: 0;
        }
        #mj-auto-panel .prompt-item .prompt-del:hover { color: #dc2626; }
        #mj-auto-panel .inline-row {
          display: flex;
          gap: 8px;
        }
        #mj-auto-panel .inline-row > div {
          flex: 1;
        }
        #mj-auto-panel .toggle-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin: 8px 0;
        }
        #mj-auto-panel .toggle-switch {
          position: relative;
          width: 36px;
          height: 20px;
          cursor: pointer;
        }
        #mj-auto-panel .toggle-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        #mj-auto-panel .toggle-slider {
          position: absolute;
          top: 0; left: 0; right: 0; bottom: 0;
          background: #374151;
          border-radius: 20px;
          transition: 0.3s;
        }
        #mj-auto-panel .toggle-slider::before {
          content: '';
          position: absolute;
          width: 16px; height: 16px;
          left: 2px; bottom: 2px;
          background: #fff;
          border-radius: 50%;
          transition: 0.3s;
        }
        #mj-auto-panel .toggle-switch input:checked + .toggle-slider {
          background: #7c3aed;
        }
        #mj-auto-panel .toggle-switch input:checked + .toggle-slider::before {
          transform: translateX(16px);
        }
        #mj-auto-panel .log-area {
          max-height: 80px;
          overflow-y: auto;
          background: #0f0f23;
          border-radius: 6px;
          padding: 6px;
          margin-top: 4px;
          font-size: 10px;
          color: #666;
          line-height: 1.5;
        }
      </style>

      <div class="panel-header" id="mj-panel-header">
        <h3>MJ 自动生成器</h3>
        <span id="mj-panel-toggle">▼</span>
      </div>
      <div class="panel-body" id="mj-panel-body">

        <!-- AI 设置 -->
        <div class="section-title" id="mj-ai-settings-toggle">AI 设置 ▸</div>
        <div id="mj-ai-settings" style="display:none;">
          <label>API 地址</label>
          <input type="text" id="mj-api-base" placeholder="https://api.openai.com/v1">
          <label>API 密钥</label>
          <input type="password" id="mj-api-key" placeholder="sk-...">
          <label>模型</label>
          <input type="text" id="mj-model" placeholder="gpt-4o">
          <button class="btn btn-secondary" id="mj-save-settings" style="margin-top:6px;">保存设置</button>
        </div>

        <!-- Theme & Generate -->
        <div class="section">
          <label>主题 / 描述</label>
          <textarea id="mj-theme" placeholder="例如：潘多拉瀑布 仰视 浪漫梦幻"></textarea>
          <div class="inline-row">
            <div>
              <label>生成数量</label>
              <input type="number" id="mj-prompt-count" min="1" max="50" value="12">
            </div>
            <div style="display:flex;align-items:flex-end;">
              <button class="btn btn-primary" id="mj-generate-btn" style="width:100%;">生成提示词</button>
            </div>
          </div>
        </div>

        <!-- Prompt List -->
        <div class="section">
          <div class="section-title">提示词 (<span id="mj-prompt-total">0</span>)</div>
          <div class="prompt-list" id="mj-prompt-list">
            <div style="color:#666;text-align:center;padding:10px;">暂无提示词</div>
          </div>
        </div>

        <!-- Controls -->
        <div class="section">
          <div class="inline-row">
            <div>
              <label>发送间隔 (秒)</label>
              <input type="number" id="mj-delay" min="1" max="120" value="5">
            </div>
            <div>
              <label>队列上限</label>
              <input type="number" id="mj-queue-limit" min="1" max="20" value="10">
            </div>
            <div>
              <label>下载间隔 (秒)</label>
              <input type="number" id="mj-download-delay" min="0.5" max="30" step="0.5" value="1.5">
            </div>
          </div>
          <div style="margin-top:8px;">
            <button class="btn btn-success" id="mj-start-btn">开始发送</button>
            <button class="btn btn-danger" id="mj-stop-btn" disabled>停止</button>
          </div>
          <div class="toggle-row">
            <span>自动下载</span>
            <label class="toggle-switch">
              <input type="checkbox" id="mj-auto-download">
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>

        <!-- Status -->
        <div class="status-bar" id="mj-status">
          <div class="status-item"><span>状态：</span><span id="mj-status-text">空闲</span></div>
          <div class="status-item"><span>队列：</span><span id="mj-queue-count">-</span></div>
          <div class="status-item"><span>已发 / 剩余：</span><span id="mj-progress">0 / 0</span></div>
        </div>

        <!-- Log -->
        <div class="section">
          <div class="section-title">日志</div>
          <div class="log-area" id="mj-log"></div>
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    initPanelEvents();
    loadSettingsToUI();
  }

  // ===== LOG =====
  function log(msg) {
    const logEl = document.getElementById('mj-log');
    if (!logEl) return;
    const time = new Date().toLocaleTimeString();
    logEl.innerHTML += `<div>[${time}] ${msg}</div>`;
    logEl.scrollTop = logEl.scrollHeight;
  }

  // ===== UI EVENTS =====
  function initPanelEvents() {
    // Toggle panel
    document.getElementById('mj-panel-header').addEventListener('click', () => {
      const body = document.getElementById('mj-panel-body');
      const toggle = document.getElementById('mj-panel-toggle');
      body.classList.toggle('collapsed');
      toggle.textContent = body.classList.contains('collapsed') ? '▶' : '▼';
    });

    // Toggle AI settings
    document.getElementById('mj-ai-settings-toggle').addEventListener('click', () => {
      const el = document.getElementById('mj-ai-settings');
      const toggle = document.getElementById('mj-ai-settings-toggle');
      if (el.style.display === 'none') {
        el.style.display = 'block';
        toggle.textContent = 'AI 设置 ▾';
      } else {
        el.style.display = 'none';
        toggle.textContent = 'AI 设置 ▸';
      }
    });

    // Save settings
    document.getElementById('mj-save-settings').addEventListener('click', () => {
      settings.apiBaseUrl = document.getElementById('mj-api-base').value.trim() || defaults.apiBaseUrl;
      settings.apiKey = document.getElementById('mj-api-key').value.trim();
      settings.model = document.getElementById('mj-model').value.trim() || defaults.model;
      saveSettings(settings);
      log('设置已保存');
    });

    // Generate prompts
    document.getElementById('mj-generate-btn').addEventListener('click', () => {
      const theme = document.getElementById('mj-theme').value.trim();
      if (!theme) { log('请输入主题'); return; }
      const count = parseInt(document.getElementById('mj-prompt-count').value) || 12;
      state.theme = theme;
      generatePrompts(theme, count);
    });

    // Start
    document.getElementById('mj-start-btn').addEventListener('click', () => {
      settings.delay = parseInt(document.getElementById('mj-delay').value) || 5;
      settings.queueLimit = parseInt(document.getElementById('mj-queue-limit').value) || 10;
      settings.downloadDelay = parseFloat(document.getElementById('mj-download-delay').value) || 1.5;
      saveSettings(settings);
      startSending();
    });

    // Stop
    document.getElementById('mj-stop-btn').addEventListener('click', stopSending);

    // Auto download toggle
    document.getElementById('mj-auto-download').addEventListener('change', (e) => {
      state.autoDownload = e.target.checked;
      if (state.autoDownload) {
        settings.downloadDelay = parseFloat(document.getElementById('mj-download-delay').value) || 1.5;
        saveSettings(settings);
        startDownloadObserver();
        log('自动下载已开启');
      } else {
        log('自动下载已关闭');
      }
    });
  }

  function loadSettingsToUI() {
    document.getElementById('mj-api-base').value = settings.apiBaseUrl;
    document.getElementById('mj-api-key').value = settings.apiKey;
    document.getElementById('mj-model').value = settings.model;
    document.getElementById('mj-delay').value = settings.delay;
    document.getElementById('mj-queue-limit').value = settings.queueLimit;
    document.getElementById('mj-download-delay').value = settings.downloadDelay;
    document.getElementById('mj-prompt-count').value = settings.promptCount;
  }

  // ===== UPDATE UI =====
  function updateStatus(text) {
    const el = document.getElementById('mj-status-text');
    if (el) el.textContent = text;
  }

  function updateQueueDisplay(count) {
    const el = document.getElementById('mj-queue-count');
    if (el) el.textContent = count;
  }

  function updateProgress() {
    const el = document.getElementById('mj-progress');
    if (el) {
      const remaining = state.prompts.length - state.currentIndex;
      el.textContent = `${state.currentIndex} / ${remaining}`;
    }
  }

  function renderPromptList() {
    const listEl = document.getElementById('mj-prompt-list');
    const totalEl = document.getElementById('mj-prompt-total');
    if (!listEl) return;

    if (state.prompts.length === 0) {
      listEl.innerHTML = '<div style="color:#666;text-align:center;padding:10px;">暂无提示词</div>';
      if (totalEl) totalEl.textContent = '0';
      return;
    }

    if (totalEl) totalEl.textContent = state.prompts.length;

    listEl.innerHTML = state.prompts.map((p, i) => {
      let cls = 'pending';
      if (i < state.currentIndex) cls = 'sent';
      else if (i === state.currentIndex && state.isRunning) cls = 'current';
      const shortText = p.length > 80 ? p.substring(0, 80) + '...' : p;
      return `<div class="prompt-item ${cls}">
        <span class="prompt-idx">${i + 1}.</span>
        <span class="prompt-text" title="${p.replace(/"/g, '&quot;')}">${shortText}</span>
        <span class="prompt-del" data-idx="${i}">×</span>
      </div>`;
    }).join('');

    // Delete handlers
    listEl.querySelectorAll('.prompt-del').forEach(el => {
      el.addEventListener('click', (e) => {
        const idx = parseInt(e.target.dataset.idx);
        if (idx < state.currentIndex) return; // don't delete already sent
        state.prompts.splice(idx, 1);
        if (state.currentIndex > idx) state.currentIndex--;
        renderPromptList();
        updateProgress();
      });
    });
  }

  // ===== AI PROMPT GENERATION =====
  function generatePrompts(theme, count) {
    if (state.isGenerating) { log('正在生成中...'); return; }
    if (!settings.apiKey) { log('请先在 AI 设置中配置 API Key'); return; }

    state.isGenerating = true;
    const btn = document.getElementById('mj-generate-btn');
    btn.disabled = true;
    btn.textContent = '生成中...';
    updateStatus('正在生成提示词...');
    log(`正在为「${theme}」生成 ${count} 个提示词`);

    const url = settings.apiBaseUrl.replace(/\/+$/, '') + '/chat/completions';

    _GM_xmlhttpRequest({
      method: 'POST',
      url: url,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${settings.apiKey}`,
      },
      data: JSON.stringify({
        model: settings.model,
        messages: [
          { role: 'system', content: STYLE_SYSTEM_PROMPT },
          {
            role: 'user',
            content: `Theme/Subject: ${theme}\n\nGenerate exactly ${count} unique MidJourney prompts based on this theme. Each prompt on its own line. No numbering, no bullet points, no extra text.`
          }
        ],
        temperature: 0.9,
      }),
      onload: (response) => {
        state.isGenerating = false;
        btn.disabled = false;
        btn.textContent = '生成提示词';

        try {
          const data = JSON.parse(response.responseText);
          if (data.error) {
            log(`API 错误: ${data.error.message || JSON.stringify(data.error)}`);
            updateStatus('API 错误');
            return;
          }

          const content = data.choices[0].message.content.trim();
          const newPrompts = content
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 10 && !line.startsWith('#') && !line.startsWith('*'));

          if (newPrompts.length === 0) {
            log('未返回有效提示词');
            updateStatus('生成失败');
            return;
          }

          // Append to existing prompts
          state.prompts.push(...newPrompts);
          renderPromptList();
          updateProgress();
          log(`已生成 ${newPrompts.length} 个提示词（共 ${state.prompts.length} 个）`);
          updateStatus('提示词就绪');
        } catch (e) {
          log(`解析错误: ${e.message}`);
          updateStatus('解析错误');
        }
      },
      onerror: (err) => {
        state.isGenerating = false;
        btn.disabled = false;
        btn.textContent = '生成提示词';
        log(`请求失败: ${err.statusText || '网络错误'}`);
        updateStatus('请求失败');
      }
    });
  }

  // ===== QUEUE READING =====
  function getQueueCount() {
    const text = document.body.innerText;
    const match = text.match(/(\d+)\s*queued\s*jobs?/i);
    return match ? parseInt(match[1]) : 0;
  }

  // ===== PROMPT SUBMISSION =====
  function submitPrompt(promptText) {
    return new Promise((resolve, reject) => {
      const textarea = document.querySelector('textarea[placeholder*="imagine" i]')
        || document.querySelector('textarea');

      if (!textarea) {
        reject(new Error('找不到输入框'));
        return;
      }

      // Focus
      textarea.focus();
      textarea.click();

      // Set value using React-compatible method
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype, 'value'
      ).set;
      nativeSetter.call(textarea, promptText);

      // Trigger React's synthetic events
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(new Event('change', { bubbles: true }));

      // Small delay then press Enter
      setTimeout(() => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
        }));
        // Also try submit via Enter keypress/keyup
        textarea.dispatchEvent(new KeyboardEvent('keypress', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
        }));
        textarea.dispatchEvent(new KeyboardEvent('keyup', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
        }));

        log(`已提交: ${promptText.substring(0, 60)}...`);
        resolve();
      }, 300);
    });
  }

  // ===== MAIN LOOP =====
  let loopTimer = null;

  function startSending() {
    if (state.isRunning) return;
    if (state.prompts.length === 0 || state.currentIndex >= state.prompts.length) {
      log('没有提示词可发送');
      return;
    }

    state.isRunning = true;
    document.getElementById('mj-start-btn').disabled = true;
    document.getElementById('mj-stop-btn').disabled = false;
    updateStatus('运行中');
    log('开始自动发送');
    renderPromptList();
    runLoop();
  }

  function stopSending() {
    state.isRunning = false;
    if (loopTimer) {
      clearTimeout(loopTimer);
      loopTimer = null;
    }
    document.getElementById('mj-start-btn').disabled = false;
    document.getElementById('mj-stop-btn').disabled = true;
    updateStatus('已停止');
    log('已停止');
    renderPromptList();
  }

  async function runLoop() {
    if (!state.isRunning) return;

    const queueCount = getQueueCount();
    updateQueueDisplay(queueCount);

    // Check if we need more prompts
    const remaining = state.prompts.length - state.currentIndex;
    if (remaining < 2 && !state.isGenerating && state.theme) {
      log('提示词不足，自动生成更多...');
      const count = parseInt(document.getElementById('mj-prompt-count').value) || 12;
      generatePrompts(state.theme, count);
    }

    // Check if done
    if (state.currentIndex >= state.prompts.length) {
      if (state.isGenerating) {
        // Wait for generation to complete
        updateStatus('等待新提示词...');
        loopTimer = setTimeout(runLoop, 2000);
        return;
      }
      log('全部提示词已发送！');
      stopSending();
      return;
    }

    // Check queue
    if (queueCount >= settings.queueLimit) {
      updateStatus(`队列已满 (${queueCount}/${settings.queueLimit})，等待中...`);
      loopTimer = setTimeout(runLoop, settings.delay * 1000);
      return;
    }

    // Submit next prompt
    const prompt = state.prompts[state.currentIndex];
    updateStatus(`发送中 ${state.currentIndex + 1}/${state.prompts.length}...`);

    try {
      await submitPrompt(prompt);
      state.currentIndex++;
      updateProgress();
      renderPromptList();
    } catch (e) {
      log(`提交错误: ${e.message}`);
    }

    // Schedule next
    loopTimer = setTimeout(runLoop, settings.delay * 1000);
  }

  // ===== AUTO DOWNLOAD =====
  let downloadObserver = null;
  let downloadQueue = [];
  let isDownloading = false;

  function startDownloadObserver() {
    if (downloadObserver) return;

    downloadObserver = new MutationObserver(() => {
      if (!state.autoDownload) return;
      scanAndEnqueueDownloads();
    });

    downloadObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    // Also do an initial scan
    scanAndEnqueueDownloads();
  }

  function scanAndEnqueueDownloads() {
    const links = document.querySelectorAll('a[href*="/jobs/"]');

    links.forEach(link => {
      const href = link.getAttribute('href');
      const match = href.match(/\/jobs\/([a-f0-9-]+)\?index=(\d+)/);
      if (!match) return;

      const jobId = match[1];
      const index = match[2];
      const downloadKey = `${jobId}_${index}`;

      if (state.downloadedJobs.has(downloadKey)) return;

      // Check if the thumbnail is loaded (means the job is complete)
      const img = link.querySelector('img');
      if (!img || !img.src || img.src.includes('placeholder')) return;
      if (img.naturalWidth === 0) return;

      state.downloadedJobs.add(downloadKey);
      downloadQueue.push({ jobId, index, downloadKey });
    });

    // Start processing queue if not already running
    if (downloadQueue.length > 0 && !isDownloading) {
      processDownloadQueue();
    }
  }

  function processDownloadQueue() {
    if (downloadQueue.length === 0) {
      isDownloading = false;
      return;
    }

    isDownloading = true;
    const { jobId, index } = downloadQueue.shift();
    const fullSizeUrl = `https://cdn.midjourney.com/${jobId}/0_${index}.png`;
    const filename = `mj_${jobId.substring(0, 8)}_${index}.png`;

    log(`Downloading [${downloadQueue.length} left]: ${filename}`);

    function scheduleNext() {
      setTimeout(processDownloadQueue, (settings.downloadDelay || 1.5) * 1000);
    }

    try {
      _GM_download({
        url: fullSizeUrl,
        name: filename,
        onerror: () => {
          log(`PNG failed, trying JPEG: ${filename}`);
          const jpegUrl = `https://cdn.midjourney.com/${jobId}/0_${index}.jpeg`;
          _GM_download({
            url: jpegUrl,
            name: filename.replace('.png', '.jpeg'),
            onerror: (err2) => { log(`Download failed: ${filename} - ${err2.error || 'unknown'}`); scheduleNext(); },
            onload: () => { log(`Downloaded (JPEG): ${filename.replace('.png', '.jpeg')}`); scheduleNext(); },
          });
        },
        onload: () => { log(`Downloaded: ${filename}`); scheduleNext(); },
      });
    } catch (e) {
      // Fallback for console mode: fetch + blob
      const jpegUrl = `https://cdn.midjourney.com/${jobId}/0_${index}.jpeg`;
      fetch(jpegUrl)
        .then(r => r.blob())
        .then(blob => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename.replace('.png', '.jpeg');
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          log(`Downloaded (fallback): ${filename.replace('.png', '.jpeg')}`);
        })
        .catch(err => log(`Download failed: ${filename} - ${err.message}`))
        .finally(scheduleNext);
    }
  }

  // ===== INIT =====
  function init() {
    // Wait for page to be ready
    if (!document.querySelector('textarea')) {
      setTimeout(init, 1000);
      return;
    }
    createPanel();
    log('MJ 自动生成器已加载');

    // Periodic queue count update
    setInterval(() => {
      const count = getQueueCount();
      updateQueueDisplay(count);
    }, 3000);
  }

  // Start
  if (document.readyState === 'complete') {
    setTimeout(init, 1000);
  } else {
    window.addEventListener('load', () => setTimeout(init, 1000));
  }
})();
