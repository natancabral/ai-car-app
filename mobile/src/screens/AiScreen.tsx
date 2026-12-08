import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { modelOf } from '../ai';
import { getStore } from '../db';
import { langInfo, t } from '../i18n';
import { userError } from '../errors-core';
import { showError } from '../errors';
import { analyzeAll, buildGlobalSummary, type GlobalAnalysis } from '../globalAnalysis';
import { PROVIDERS, providerInfo, testConnection, type Provider } from '../llm';
import { getApiKey, setApiKey } from '../secret';
import type { Settings } from '../settings';
import { load, save } from '../store';
import { Block, Body, Bullets, LEVEL_COLOR, lvl } from '../ui/Blocks';
import { C } from '../ui/theme';

interface Saved {
  at: number | null;
  provider: Provider | null;
  model: string;
  result: GlobalAnalysis | null;
}

const NOTE = (p: string) => ({ alta: C.red, media: C.amber, baixa: C.green })[p] ?? C.dim;
const info = (msg: string) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert(t('app.name'), msg));

function GlobalView({ a }: { a: GlobalAnalysis }) {
  const f = a.falhas_e_erros;
  return (
    <View style={{ gap: 10 }}>
      <View style={s.hero}>
        <Text style={s.dim}>{t('gl.score')}</Text>
        <Text style={s.big}>{a.nota_geral}<Text style={{ fontSize: 22, color: C.dim }}> /10</Text></Text>
        <Text style={s.summary}>{a.resumo_geral}</Text>
      </View>

      <Block title={t('an.fuel')} tag={lvl(a.consumo.tendencia)} tagColor={LEVEL_COLOR[a.consumo.tendencia]}>
        <Body>{a.consumo.explicacao}</Body>
        {a.consumo.onde_gasta_mais ? <Body>{t('gl.whereMost', { v: a.consumo.onde_gasta_mais })}</Body> : null}
        <Bullets items={a.consumo.dicas} />
      </Block>

      <Block title={t('gl.driving')} tag={lvl(a.conducao.pe_pesado)} tagColor={LEVEL_COLOR[a.conducao.pe_pesado]}>
        <Body>{a.conducao.padrao}</Body>
        <Bullets items={a.conducao.evidencias} />
      </Block>

      <Block title={t('gl.perf')}>
        <Body>{a.aceleracao_desempenho.avaliacao}</Body>
        <Bullets items={a.aceleracao_desempenho.observacoes} />
      </Block>

      <Block title={t('gl.faults')} tag={lvl(f.situacao)} tagColor={LEVEL_COLOR[f.situacao]}>
        {f.codigos_importantes.map((c, i) => (
          <View key={i} style={s.code}>
            <Text style={s.codeId}>{c.codigo} <Text style={s.dim}>· {c.recorrencia}</Text></Text>
            <Body>{c.significado}</Body>
            {c.acao ? <Text style={s.bullet}>🔧 {c.acao}</Text> : null}
          </View>
        ))}
        <Body>{f.observacao}</Body>
      </Block>

      <Block title={t('an.gas')} tag={t('an.suspicion', { level: lvl(a.combustivel.suspeita_ruim) })} tagColor={LEVEL_COLOR[a.combustivel.suspeita_ruim]}>
        <Text style={s.dim}>{t('gl.confidence', { level: lvl(a.combustivel.confianca) })}</Text>
        <Bullets items={a.combustivel.evidencias} />
        <Body>{a.combustivel.observacao}</Body>
      </Block>

      {a.saude_motor.alertas.length > 0 && (
        <Block title={t('an.engine')}>
          <Bullets items={a.saude_motor.alertas} />
        </Block>
      )}

      <Block title={t('gl.plan')}>
        {a.plano_de_acao.map((p, i) => (
          <View key={i} style={s.code}>
            <Text style={[s.codeId, { color: NOTE(p.prioridade) }]}>{lvl(p.prioridade).toUpperCase()} · {p.acao}</Text>
            <Text style={s.bullet}>{p.motivo}</Text>
          </View>
        ))}
      </Block>
      <Text style={s.note}>{t('an.disclaimer')}</Text>
    </View>
  );
}

interface Props {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}

export function AiScreen({ settings, update }: Props) {
  const provider = settings.aiProvider;
  const pinfo = providerInfo(provider);
  const model = modelOf(provider, settings.aiModels);

  const [key, setKey] = useState('');
  const [keySaved, setKeySaved] = useState(false);
  const [busy, setBusy] = useState<'test' | 'run' | 'preview' | null>(null);
  const [saved, setSaved] = useState<Saved>({ at: null, provider: null, model: '', result: null });
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => void load<Saved>('globalAnalysis', { at: null, provider: null, model: '', result: null }).then(setSaved), []);
  useEffect(() => {
    setKey('');
    setKeySaved(false);
    void getApiKey(provider).then((k) => { setKey(k); setKeySaved(!!k); });
  }, [provider]);

  const guard = (kind: 'test' | 'run' | 'preview', fn: () => Promise<void>) => async () => {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const persistKey = useCallback(async () => {
    await setApiKey(provider, key);
    setKeySaved(!!key.trim());
  }, [provider, key]);

  const test = guard('test', async () => {
    if (!key.trim()) throw userError(t('ai.pasteKey'));
    await persistKey();
    await testConnection(provider, model, key.trim());
    info(t('ai.testOk', { p: pinfo.label, m: model }));
  });

  const showPreview = guard('preview', async () => {
    if (preview) return setPreview(null);
    setPreview(JSON.stringify(await buildGlobalSummary(await getStore()), null, 2));
  });

  const run = guard('run', async () => {
    if (!key.trim()) throw userError(t('ai.pasteKeyFor', { p: pinfo.label }));
    await persistKey();
    const summary = await buildGlobalSummary(await getStore());
    const result = await analyzeAll(summary, { provider, model, apiKey: key.trim() });
    const next: Saved = { at: Date.now(), provider, model, result };
    setSaved(next);
    await save('globalAnalysis', next);
  });

  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h}>{t('ai.title')}</Text>
      <Text style={s.note}>{t('ai.note')}</Text>

      <Text style={s.section}>{t('ai.provider')}</Text>
      <View style={s.chips}>
        {PROVIDERS.map((p) => (
          <Pressable key={p.id} onPress={() => update({ aiProvider: p.id })} style={[s.chip, provider === p.id && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: provider === p.id }}>
            <Text style={[s.chipTxt, provider === p.id && { color: '#04121a' }]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={s.card}>
        <Text style={s.label}>{t('ai.model')}</Text>
        <TextInput
          value={settings.aiModels[provider] ?? ''}
          onChangeText={(v) => update({ aiModels: { ...settings.aiModels, [provider]: v } })}
          placeholder={pinfo.defaultModel}
          placeholderTextColor={C.dim}
          autoCapitalize="none"
          autoCorrect={false}
          style={s.input}
          accessibilityLabel={t('ai.modelA11y')}
        />
        <Text style={s.hint}>{t('ai.modelHint', { def: pinfo.defaultModel })}</Text>

        <Text style={[s.label, { marginTop: 10 }]}>{t('ai.key', { p: pinfo.label })}</Text>
        <TextInput
          value={key}
          onChangeText={(v) => { setKey(v); setKeySaved(false); }}
          onBlur={persistKey}
          placeholder={pinfo.keyHint}
          placeholderTextColor={C.dim}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          style={s.input}
          accessibilityLabel={t('ai.keyA11y', { p: pinfo.label })}
        />
        <Text style={s.hint}>{keySaved ? t('ai.keySaved') : ''}{t('ai.keyHint', { url: pinfo.keyUrl })}</Text>
        <Pressable disabled={busy != null} onPress={test} style={[s.ghost, busy && { opacity: 0.5 }]} accessibilityRole="button">
          {busy === 'test' ? <ActivityIndicator color={C.cyan} /> : <Text style={s.ghostTxt}>{t('ai.test')}</Text>}
        </Pressable>
      </View>

      <Pressable disabled={busy != null} onPress={run} style={[s.cta, busy && { opacity: 0.6 }]} accessibilityRole="button">
        {busy === 'run' ? <ActivityIndicator color="#04121a" /> : null}
        <Text style={s.ctaTxt}>{busy === 'run' ? t('ai.running') : saved.result ? t('ai.analyzeAgain') : t('ai.analyzeAll')}</Text>
      </Pressable>

      <Pressable disabled={busy != null} onPress={showPreview} hitSlop={8}>
        <Text style={s.link}>{preview ? t('ai.hidePreview') : t('ai.preview')}</Text>
      </Pressable>
      {preview ? <Text style={s.code2} selectable>{preview}</Text> : null}

      {saved.result ? (
        <>
          <Text style={s.section}>
            {t('ai.last', { date: new Date(saved.at!).toLocaleString(langInfo().locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), p: providerInfo(saved.provider!).label, m: saved.model })}
          </Text>
          <GlobalView a={saved.result} />
        </>
      ) : (
        <Text style={s.dim}>{t('ai.none')}</Text>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 44 },
  h: { color: C.text, fontSize: 26, fontWeight: '800', marginLeft: 56 },
  note: { color: C.dim, fontSize: 12, lineHeight: 18 },
  section: { color: C.dim, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipOn: { backgroundColor: C.cyan, borderColor: C.cyan },
  chipTxt: { color: C.text, fontWeight: '800', fontSize: 13 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, gap: 6 },
  label: { color: C.text, fontSize: 13, fontWeight: '700' },
  input: { color: C.text, backgroundColor: C.card2, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  hint: { color: C.dim, fontSize: 11, lineHeight: 16 },
  ghost: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.cyan, paddingVertical: 11, borderRadius: 12, marginTop: 6, minHeight: 44 },
  ghostTxt: { color: C.cyan, fontWeight: '800' },
  cta: { flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: C.cyan, borderRadius: 16, height: 54 },
  ctaTxt: { color: '#04121a', fontSize: 17, fontWeight: '800' },
  link: { color: C.cyan, fontSize: 12, textDecorationLine: 'underline', textAlign: 'center' },
  code2: { color: C.dim, fontSize: 10, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: C.card, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: C.line },
  hero: { backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 20, alignItems: 'center', gap: 4 },
  dim: { color: C.dim, fontSize: 12, lineHeight: 18 },
  big: { color: C.text, fontSize: 56, fontWeight: '800' },
  summary: { color: C.text, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 6 },
  code: { gap: 2, paddingVertical: 4 },
  codeId: { color: C.text, fontSize: 14, fontWeight: '800' },
  bullet: { color: C.dim, fontSize: 13, lineHeight: 19 },
});
