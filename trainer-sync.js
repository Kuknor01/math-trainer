/* ============================================================
   trainer-sync.js — модуль синхронизации тренажёра с Supabase.
   Без зависимостей (обычный fetch). Подключается ПОСЛЕ основного
   скрипта тренажёра:

     <script src="trainer-sync.js"></script>
     <script>
       TrainerSync.init('https://ВАШ-ПРОЕКТ.supabase.co', 'ANON_КЛЮЧ',
                        'UUID_ГРУППЫ', 'КОД_ГРУППЫ');
     </script>

   Вызовы из тренажёра:
     TrainerSync.joinAs('Имя')                       — при входе ученика;
     TrainerSync.pushResult({ topicId, topicName,    — в конце круга
                              level, ok, total, grade });
   Ошибки сети не мешают тренировке: отправка тихо пропускается.
   ============================================================ */
(function () {
  'use strict';
  let BASE = '', KEY = '', GROUP_ID = '', GROUP_CODE = '';
  const LS_DEVICE = 'mtSyncDeviceId';

  function deviceId() {
    let id = null;
    try { id = localStorage.getItem(LS_DEVICE); } catch (e) {}
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(LS_DEVICE, id); } catch (e) {}
    }
    return id;
  }

  async function api(path, options) {
    const res = await fetch(BASE + path, Object.assign({
      headers: {
        'apikey': KEY,
        'Authorization': 'Bearer ' + KEY,
        'Content-Type': 'application/json'
      }
    }, options || {}));
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { msg += ' ' + JSON.stringify(await res.json()).slice(0, 300); } catch (e) {}
      throw new Error('TrainerSync: ' + msg);
    }
    return res.status === 204 ? null : res.json();
  }

  function init(url, anonKey, groupId, groupCode) {
    BASE = String(url || '').replace(/\/+$/, '');
    KEY = anonKey || '';
    GROUP_ID = groupId || '';
    GROUP_CODE = groupCode || '';
    return { ready: !!(BASE && KEY && GROUP_ID), deviceId: deviceId() };
  }

  /* Регистрация/переименование ученика (upsert по группе + устройству). */
  async function joinAs(name) {
    if (!BASE) throw new Error('TrainerSync не инициализирован');
    const row = {
      group_id: GROUP_ID,
      group_code: GROUP_CODE,
      device_id: deviceId(),
      name: String(name || 'Ученик').slice(0, 40)
    };
    await api('/rest/v1/students?on_conflict=group_id,device_id', {
      method: 'POST',
      headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(row)
    });
    return deviceId();
  }

  /* Отправка результата круга. Возвращает true при успехе. */
  async function pushResult(r) {
    if (!BASE || !r) return false;
    const row = {
      group_id: GROUP_ID,
      device_id: deviceId(),
      topic_id: String(r.topicId || '').slice(0, 40),
      topic_name: String(r.topicName || '').slice(0, 120),
      grade: r.grade | 0,
      level: r.level | 0,
      ok: r.ok | 0,
      total: r.total | 0
    };
    try {
      await api('/rest/v1/sessions', {
        method: 'POST',
        headers: { 'Prefer': 'return=minimal' },
        body: JSON.stringify(row)
      });
      return true;
    } catch (e) {
      if (typeof console !== 'undefined' && console.warn) console.warn('TrainerSync:', e);
      return false;
    }
  }

  window.TrainerSync = { init, joinAs, pushResult, deviceId };
})();
