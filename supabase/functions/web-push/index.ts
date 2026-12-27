// Supabase Edge Function: web-push
// Handles VAPID key provisioning, push subscription storage, test push, and background push delivery (RFC 8291 + VAPID ES256).
// Deploy with: npx supabase functions deploy web-push --use-api --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function b64UrlEncode(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlDecode(str: string): Uint8Array {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function getOrCreateVapidKeys(adminClient: ReturnType<typeof createClient>) {
  const { data: existing } = await adminClient
    .from('push_config')
    .select('public_key, private_jwk')
    .eq('id', 'default')
    .maybeSingle();

  if (existing?.public_key && existing?.private_jwk) {
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      existing.private_jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    return { publicKeyB64: existing.public_key as string, privateKey };
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );

  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const publicKeyB64 = b64UrlEncode(rawPub);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);

  await adminClient.from('push_config').upsert({
    id: 'default',
    public_key: publicKeyB64,
    private_jwk: privateJwk,
  });

  return { publicKeyB64, privateKey: keyPair.privateKey };
}

async function createVapidAuthHeader(
  endpoint: string,
  publicKeyB64: string,
  privateKey: CryptoKey
): Promise<string> {
  const url = new URL(endpoint);
  const audience = `${url.protocol}//${url.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const enc = new TextEncoder();

  const headerB64 = b64UrlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = b64UrlEncode(
    enc.encode(JSON.stringify({ aud: audience, exp, sub: 'mailto:dti-portal@rajalakshmi.edu.in' }))
  );
  const unsigned = `${headerB64}.${payloadB64}`;

  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      enc.encode(unsigned)
    )
  );
  const jwt = `${unsigned}.${b64UrlEncode(sig)}`;
  return `vapid t=${jwt}, k=${publicKeyB64}`;
}

async function encryptWebPushPayload(
  payloadText: string,
  p256dhB64: string,
  authB64: string
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const uaPublicBytes = b64UrlDecode(p256dhB64);
  const authSecret = b64UrlDecode(authB64);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));

  const sharedSecretBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256
  );

  const ikmKey = await crypto.subtle.importKey('raw', sharedSecretBits, 'HKDF', false, ['deriveBits']);
  const keyInfo = concatBytes(
    enc.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const prkBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: authSecret, info: keyInfo },
    ikmKey,
    256
  );

  const prkKey = await crypto.subtle.importKey('raw', prkBits, 'HKDF', false, ['deriveBits']);
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const cekBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('Content-Encoding: aes128gcm\0') },
    prkKey,
    128
  );
  const nonceBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('Content-Encoding: nonce\0') },
    prkKey,
    96
  );

  const cek = await crypto.subtle.importKey('raw', cekBits, 'AES-GCM', false, ['encrypt']);
  const paddedPlaintext = concatBytes(enc.encode(payloadText), new Uint8Array([2]));

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(nonceBits) }, cek, paddedPlaintext)
  );

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);

  return concatBytes(
    salt,
    rs,
    new Uint8Array([asPublicBytes.length]),
    asPublicBytes,
    ciphertext
  );
}

async function sendPushMessage(
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: Record<string, unknown>,
  publicKeyB64: string,
  privateKey: CryptoKey
): Promise<{ ok: boolean; status: number; gone?: boolean }> {
  const body = await encryptWebPushPayload(JSON.stringify(payload), sub.p256dh, sub.auth);
  const authHeader = await createVapidAuthHeader(sub.endpoint, publicKeyB64, privateKey);

  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '86400',
    },
    body,
  });

  return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userRes } = await userClient.auth.getUser();
    const actor = userRes?.user ?? null;

    const body = req.method === 'GET' ? { action: 'vapid-public-key' } : await req.json();
    const action = String(body?.action ?? 'vapid-public-key');

    const { publicKeyB64, privateKey } = await getOrCreateVapidKeys(adminClient);

    if (action === 'vapid-public-key') {
      return new Response(JSON.stringify({ publicKey: publicKeyB64 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!actor) {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'subscribe') {
      const sub = body.subscription;
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return new Response(JSON.stringify({ error: 'Invalid push subscription payload.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error } = await adminClient.from('push_subscriptions').upsert(
        {
          user_id: actor.id,
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          user_agent: String(body.userAgent ?? '').slice(0, 240),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      );
      if (error) throw error;

      return new Response(JSON.stringify({ subscribed: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'unsubscribe') {
      const endpoint = String(body.endpoint ?? '');
      let query = adminClient.from('push_subscriptions').delete().eq('user_id', actor.id);
      if (endpoint) query = query.eq('endpoint', endpoint);
      const { error } = await query;
      if (error) throw error;

      return new Response(JSON.stringify({ unsubscribed: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'send-test' || action === 'send') {
      const targetUserIds: string[] =
        action === 'send-test'
          ? [actor.id]
          : Array.isArray(body.userIds) && body.userIds.length > 0
          ? body.userIds
          : [actor.id];

      const { data: subs, error: subErr } = await adminClient
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .in('user_id', targetUserIds);
      if (subErr) throw subErr;

      if (!subs || subs.length === 0) {
        return new Response(
          JSON.stringify({ sent: 0, failed: 0, error: 'No active push subscription found for this device.' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const payload = {
        title: String(body.title ?? 'REC DTI Portal (GE23627)'),
        body: String(
          body.body ??
            'Background Web Push is active! You will receive real-time review schedules, mark publications, and project verification alerts.'
        ),
        url: String(body.url ?? '/'),
        tag: String(body.tag ?? 'dti-portal-push'),
      };

      let sent = 0;
      let failed = 0;
      const goneIds: string[] = [];

      for (const s of subs) {
        try {
          const r = await sendPushMessage(s, payload, publicKeyB64, privateKey);
          if (r.ok) sent++;
          else {
            failed++;
            if (r.gone) goneIds.push(s.id);
          }
        } catch {
          failed++;
        }
      }

      if (goneIds.length > 0) {
        await adminClient.from('push_subscriptions').delete().in('id', goneIds);
      }

      return new Response(JSON.stringify({ sent, failed, total: subs.length }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Web Push error.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
