/* RWDent: arquivo privado de recuperação da clínica, gerado exclusivamente no dispositivo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RWBackupCompleto = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const FORMAT = 'rwdent-backup-clinica-v2';
  const TABLES = Object.freeze([
    'pacientes', 'agendamentos', 'profissionais', 'procedimentos_dentes',
    'atendimentos_odonto', 'plano_tratamento', 'financeiro_config',
    'prontuarios', 'anamneses', 'lista_espera', 'estoque_lotes', 'rwdent_orcamento_acompanhamento'
  ]);
  const KEYS = Object.freeze({rwdent_orcamento_acompanhamento:['orcamento_id','criado_em']});
  const BUCKETS = Object.freeze(['galeria', 'branding']);
  const PAGE = 100;
  const MAX_FILES = 12000;
  const MAX_BYTES = 48 * 1024 * 1024;
  const safeSegment = (value) => typeof value === 'string' && value.length > 0 &&
    value !== '.' && value !== '..' && !/[%?#:]/.test(value) && !/[\/\\\x00-\x1f\x7f]/.test(value);
  const bytesFor = (value) => new TextEncoder().encode(value).byteLength;
  function assertScope(row, expected) {
    if (!row || String(row.clinica_id) !== expected) throw new Error('Registro fora da clínica; exportação cancelada.');
  }
  function asBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }
  async function sha256(bytes, cryptoImpl) {
    const hash = await cryptoImpl.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('');
  }
  async function readTable(client, table, clinicId, guard) {
    const rows = [];
    const ids = new Set();
    const keys = KEYS[table] || ['id'];
    for (let offset = 0;; offset += PAGE) {
      guard();
      let query = client.from(table).select('*').eq('clinica_id', clinicId);
      for(const key of keys) query = query.order(key, {ascending:true});
      const { data, error } = await query.range(offset, offset + PAGE - 1);
      guard();
      if (error || !Array.isArray(data)) throw new Error('Não foi possível exportar ' + table + '.');
      for (const row of data) {
        assertScope(row, clinicId);
        if (keys.some(k=>row[k]==null)) throw new Error('Identificação de registro incompleta.');
        const identity=JSON.stringify(keys.map(k=>row[k]));
        if (ids.has(identity)) throw new Error('Dados mudaram durante a exportação. Tente novamente.');
        ids.add(identity);
        rows.push(row);
      }
      if (data.length < PAGE) break;
    }
    return rows;
  }
  async function listObjects(client, bucket, clinicId, guard) {
    const pending = [clinicId], found = [], visited = new Set();
    while (pending.length) {
      const prefix = pending.pop();
      if (visited.has(prefix) || visited.size > MAX_FILES || prefix.split('/').length > 12) {
        throw new Error('Estrutura de arquivos inesperada; exportação cancelada.');
      }
      visited.add(prefix);
      const names = new Set();
      for (let offset = 0;; offset += PAGE) {
        guard();
        const { data, error } = await client.storage.from(bucket).list(prefix, {
          limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' }
        });
        guard();
        if (error || !Array.isArray(data)) throw new Error('Não foi possível listar arquivos de ' + bucket + '.');
        for (const row of data) {
          if (!safeSegment(row?.name) || names.has(row.name)) throw new Error('Nome de arquivo inesperado ou lista modificada durante a exportação.');
          names.add(row.name);
          const path = prefix + '/' + row.name;
          if (row.id == null && row.metadata == null) pending.push(path);
          else {
            if (row.id == null) throw new Error('Arquivo sem identificação; exportação cancelada.');
            found.push({ path, size: Number(row.metadata?.size), type: row.metadata?.mimetype || '', updated_at: row.updated_at || null });
            if (found.length > MAX_FILES) throw new Error('Muitos arquivos; exportação cancelada sem salvar uma cópia parcial.');
          }
        }
        if (data.length < PAGE) break;
      }
    }
    return found.sort((a,b) => a.path.localeCompare(b.path));
  }
  async function createArchive({ client, clinicId, ownerId, clinic, guard, progress = () => {}, maxBytes = MAX_BYTES, cryptoImpl = globalThis.crypto }) {
    clinicId = String(clinicId);
    if (!safeSegment(clinicId) || !ownerId || !clinic || String(clinic.id) !== clinicId ||
      String(clinic.user_id) !== String(ownerId) || typeof guard !== 'function' || !cryptoImpl?.subtle) {
      throw new Error('Entre como titular da clínica, em uma conexão segura.');
    }
    guard();
    const started = new Date().toISOString();
    const tables = {};
    let countBytes = 0;
    const limit = () => {
      if (countBytes > maxBytes) throw new Error('Backup grande demais para este navegador. Nenhum arquivo incompleto foi salvo. Use o backup profissional em computador.');
    };
    for (const table of TABLES) {
      progress('Exportando registros de ' + table + '…');
      const rows = await readTable(client, table, clinicId, guard);
      if (table === 'financeiro_config' && rows.length > 1) throw new Error('Existe mais de um registro financeiro. Confira a base antes de exportar.');
      tables[table] = rows;
      countBytes += bytesFor(JSON.stringify(rows));
      limit();
    }
    const files = [];
    const listed = {};
    for (const bucket of BUCKETS) {
      progress('Conferindo arquivos da clínica…');
      listed[bucket] = await listObjects(client, bucket, clinicId, guard);
      for (const item of listed[bucket]) {
        if (Number.isFinite(item.size) && countBytes + Math.ceil(item.size * 4 / 3) > maxBytes) {
          throw new Error('Backup grande demais para este navegador. Nenhum arquivo incompleto foi salvo.');
        }
        guard();
        progress('Copiando fotos e anexos: ' + (files.length + 1) + '…');
        const { data, error } = await client.storage.from(bucket).download(item.path);
        guard();
        if (error || !data || typeof data.arrayBuffer !== 'function') throw new Error('Não foi possível copiar um arquivo de ' + bucket + '. Nenhum backup incompleto foi salvo.');
        const bytes = new Uint8Array(await data.arrayBuffer());
        guard();
        if (Number.isFinite(item.size) && bytes.length !== item.size) throw new Error('Arquivo mudou durante a cópia. Tente novamente.');
        const content = asBase64(bytes);
        countBytes += content.length + 400;
        limit();
        files.push({ bucket, path: item.path, tipo: data.type || item.type || 'application/octet-stream', bytes: bytes.length,
          sha256: await sha256(bytes, cryptoImpl), atualizado_em: item.updated_at, encoding: 'base64', conteudo: content });
      }
    }
    // Reconfere o inventário dos arquivos; evita declarar completo após alterações concorrentes.
    for (const bucket of BUCKETS) {
      const current = await listObjects(client, bucket, clinicId, guard);
      if (JSON.stringify(current) !== JSON.stringify(listed[bucket])) throw new Error('Os arquivos mudaram durante o backup. Tente novamente.');
    }
    guard();
    const archive = { formato: FORMAT, inicio_em: started, exportado_em: new Date().toISOString(),
      clinica: { ...clinic }, tabelas: tables, arquivos: files,
      manifesto: { tabelas: Object.fromEntries(TABLES.map(t => [t, tables[t].length])),
        total_arquivos: files.length, bytes_originais: files.reduce((n, f) => n + f.bytes, 0),
        escopo: 'Registros operacionais da clínica, lotes e acompanhamento de orçamento, fotos e arquivos atuais nos buckets galeria e branding. Não inclui senhas, tokens de acesso, configuração interna do Supabase ou backup global. Restauração completa é assistida; não importar pelo restaurador legado.' } };
    const json = JSON.stringify(archive);
    if (bytesFor(json) > maxBytes) throw new Error('Backup grande demais para este navegador. Nenhum arquivo incompleto foi salvo.');
    progress('Cópia preparada. Salve em um local privado.');
    return { json, total: files.length, size: bytesFor(json), format: FORMAT };
  }
  return Object.freeze({ createArchive, format: FORMAT, tables: TABLES, buckets: BUCKETS });
});
