const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:net');
const strict = require('node:assert/strict');
let checks = 0;
const assert = {
  equal(...args) { strict.equal(...args); checks += 1; },
  deepEqual(...args) { strict.deepEqual(...args); checks += 1; },
  ok(...args) { strict.ok(...args); checks += 1; },
  async rejects(...args) { await strict.rejects(...args); checks += 1; }
};

async function startDatabase() {
  if (!process.argv.includes('--concurrency')) return { db: new PGlite() };

  const { default: EmbeddedPostgres } = await import(require.resolve('embedded-postgres'));
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lisa-pg-'));
  const server = new EmbeddedPostgres({
    databaseDir: directory, port, user: 'postgres', password: 'isolated-fixture',
    persistent: false, onLog: () => {}, onError: message => console.error(message)
  });
  await server.initialise();
  await server.start();
  const primary = server.getPgClient();
  const second = server.getPgClient();
  const observer = server.getPgClient();
  await Promise.all([primary.connect(), second.connect(), observer.connect()]);
  return {
    db: {
      query: primary.query.bind(primary),
      exec: primary.query.bind(primary),
      async close() {
        await Promise.all([primary.end(), second.end(), observer.end()]);
        await server.stop();
      }
    },
    second,
    async waitForBlock() {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const result = await observer.query('SELECT cardinality(pg_blocking_pids($1)) AS count',[second.processID]);
        if (result.rows[0].count > 0) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error('The second PostgreSQL session did not block as expected.');
    }
  };
}

async function run() {
  const { db, second: concurrentClient, waitForBlock } = await startDatabase();
  try {
    // Supabase-specific Auth/Storage stand-ins. SQL functions, privileges,
    // role policies, constraints and transaction rollback use PostgreSQL.
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, invited_at timestamptz);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      CREATE TABLE storage.objects (id uuid, bucket_id text);
    `);
    for (const name of fs.readdirSync('supabase/migrations').sort()) {
      if (name.includes('_seed_')) continue;
      const source = fs.readFileSync(`supabase/migrations/${name}`, 'utf8')
        .replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', '');
      await db.exec(source);
    }
    const staff = '00000000-0000-4000-8000-000000000001';
    const guest = '00000000-0000-4000-8000-000000000002';
    const key = '00000000-0000-4000-8000-000000000003';
    const failureKey = '00000000-0000-4000-8000-000000000004';
    await db.query(`INSERT INTO auth.users VALUES ($1,'lisanicolenyllc@gmail.com',now(),null),($2,'guest@example.invalid',now(),null)`,[staff,guest]);
    await db.exec("INSERT INTO public.categories(name,slug) VALUES ('Lip Liners','lip-liners')");
    await db.exec('GRANT SELECT ON public.products, public.product_variants, public.inventory, public.orders, public.customers TO authenticated');
    const product = {
      name: 'Fixture liner', category: 'lip-liners', price_cents: 1000, sale_price_cents: 800,
      status: 'published', sku: 'P-ONE', description: 'Fixture'
    };
    const variant = { shade_name: 'Rose', color_hex: '#123456', sku: 'V-ONE', price_override_cents: 700 };
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${guest}'`);
    await assert.rejects(db.query('SELECT public.save_commerce_product(null,null,$1,$2)',[product,variant]), { code: '42501' });
    assert.deepEqual((await db.query('SELECT public.read_published_catalog() AS data')).rows[0].data, []);
    await assert.rejects(db.query('SELECT public.read_commerce_report(30)'), { code:'42501' });
    await assert.rejects(db.query('SELECT public.read_commerce_customers(true)'), { code:'42501' });
    await db.exec(`SET request.jwt.claim.sub = '${staff}'`);
    const productId = (await db.query('SELECT public.save_commerce_product(null,null,$1,$2) AS id',[product,variant])).rows[0].id;
    const first = (await db.query('SELECT public.read_published_catalog() AS data')).rows[0].data[0];
    assert.equal(first.product_id, productId);
    assert.equal(first.price_cents, 700);
    assert.equal(first.available, false);
    await db.query('SELECT public.adjust_commerce_inventory($1,0,3,$2)',[first.variant_id,'Fixture intake']);
    await assert.rejects(db.query('SELECT public.adjust_commerce_inventory($1,0,10,$2)',[first.variant_id,'Stale count']), { code: '40001' });
    await db.query('SELECT public.save_commerce_product($1,null,$2,$3)',[productId,product,{...variant,shade_name:'Wine',sku:'V-TWO'}]);
    const catalog = (await db.query('SELECT public.read_published_catalog() AS data')).rows[0].data;
    const second = catalog.find(item => item.sku === 'V-TWO');
    assert.equal(catalog.find(item => item.sku === 'V-ONE').available,true);
    assert.ok(!Object.hasOwn(second,'reserved_quantity'));
    assert.equal(catalog.length, 2);
    await assert.rejects(db.query('SELECT public.save_commerce_product(null,null,$1,$2)',[product,variant]), { code: '23505' });
    const buyer = { name:'Fixture', email:'buyer@example.invalid', address:'Test address', city:'Test City', state:'NY', postal_code:'10001' };
    const sessionHash = 'a'.repeat(64);
    const lines = [{ variant_id:first.variant_id,quantity:2 }];
    await assert.rejects(db.query('SELECT public.create_sandbox_checkout_quote($1,$2,$3,$4)',[key,JSON.stringify(lines),buyer,sessionHash]), { code:'42501' });
    await db.exec('RESET ROLE; SET ROLE service_role');
    const quote = async (id,items) => (await db.query('SELECT public.create_sandbox_checkout_quote($1,$2,$3,$4) AS data',[id,JSON.stringify(items),buyer,sessionHash])).rows[0].data;
    await assert.rejects(quote(failureKey,[{...lines[0],quantity:1},{variant_id:second.variant_id,quantity:1}]), { code:'23514' });
    await assert.rejects(quote(failureKey,[{...lines[0],quantity:1.5}]), { code:'22023' });
    const hold = await quote(key,lines);
    assert.equal(hold.total_cents,1900);
    assert.deepEqual(await quote(key,lines),hold);
    await assert.rejects(quote(key,[{...lines[0],quantity:1}]), { code:'23505' });
    await db.query("SELECT public.bind_sandbox_paypal_order($1,'FIXTUREPAYPALID')",[key]);
    await db.query("SELECT public.bind_sandbox_paypal_order($1,'FIXTUREPAYPALID')",[key]);
    await assert.rejects(db.query("SELECT public.bind_sandbox_paypal_order($1,'OTHERPAYPALID')",[key]), { code:'23505' });
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.orders')).rows[0].n,1);
    assert.equal((await db.query('SELECT reserved_quantity FROM public.inventory WHERE variant_id=$1',[first.variant_id])).rows[0].reserved_quantity,2);
    assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.payments')).rows[0].n,1);
    await db.exec('SET ROLE service_role');
    const readCheckout = async hash => (await db.query('SELECT public.read_sandbox_paypal_checkout($1,$2) AS data',[key,hash])).rows[0].data;
    assert.equal(await readCheckout('b'.repeat(64)),null);
    assert.equal((await readCheckout(sessionHash)).provider_order_id,'FIXTUREPAYPALID');
    await assert.rejects(db.query('SELECT public.create_sandbox_checkout_quote($1,$2,$3,$4)',[key,JSON.stringify(lines),buyer,'b'.repeat(64)]), { code:'23505' });
    const settle = async (provider,checkout,order,capture,amount,currency,event) => (await db.query(
      'SELECT public.reconcile_sandbox_paypal_capture($1,$2,$3,$4,$5,$6,$7) AS result',[provider,checkout,order,capture,amount,currency,event]
    )).rows[0].result;
    assert.equal(await settle('FIXTUREPAYPALID',key,hold.order_id,'TESTCAPTURE',1800,'USD',null),'capture_mismatch');
    assert.equal(await settle('FIXTUREPAYPALID',key,hold.order_id,'TESTCAPTURE',1900,'EUR',null),'capture_mismatch');
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT payment_status FROM public.orders WHERE id=$1',[hold.order_id])).rows[0].payment_status,'pending');
    await db.exec("ALTER TABLE public.email_outbox ADD CONSTRAINT fixture_outbox_failure CHECK (false); SET ROLE service_role");
    await assert.rejects(settle('FIXTUREPAYPALID',key,hold.order_id,'TESTCAPTURE',1900,'USD',null), { code:'23514' });
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT reserved_quantity FROM public.inventory WHERE variant_id=$1',[first.variant_id])).rows[0].reserved_quantity,2);
    assert.equal((await db.query('SELECT payment_status FROM public.orders WHERE id=$1',[hold.order_id])).rows[0].payment_status,'pending');
    await db.exec('ALTER TABLE public.email_outbox DROP CONSTRAINT fixture_outbox_failure; SET ROLE service_role');
    assert.equal(await settle('FIXTUREPAYPALID',key,hold.order_id,'TESTCAPTURE',1900,'USD',null),'paid');
    assert.equal(await settle('FIXTUREPAYPALID',key,hold.order_id,'TESTCAPTURE',1900,'USD','WH-TEST'),'paid');
    assert.equal(await settle('FIXTUREPAYPALID',key,hold.order_id,'TESTCAPTURE',1900,'USD','WH-TEST'),'paid');
    await db.exec('RESET ROLE');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.payment_events WHERE event_id='WH-TEST'")).rows[0].n,1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.inventory_movements WHERE movement_type='sale'")).rows[0].n,1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.email_outbox')).rows[0].n,1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.order_status_history')).rows[0].n,1);
    assert.equal((await db.query("SELECT order_count FROM public.customers WHERE email='buyer@example.invalid'")).rows[0].order_count,1);
    await db.exec('SET ROLE service_role');
    await db.query("SELECT public.observe_sandbox_paypal_event('WH-PENDING','PAYMENT.CAPTURE.PENDING','FIXTUREPAYPALID','TESTCAPTURE')");
    await db.query("SELECT public.observe_sandbox_paypal_event('WH-PENDING','PAYMENT.CAPTURE.PENDING','FIXTUREPAYPALID','TESTCAPTURE')");
    await db.exec('RESET ROLE');
    assert.deepEqual((await db.query("SELECT payload->>'order_id' AS order_id,processed_status FROM public.payment_events WHERE event_id='WH-PENDING'")).rows,
      [{ order_id: hold.order_id, processed_status: 'observed' }]);
    assert.equal((await db.query('SELECT payment_status FROM public.orders WHERE id=$1',[hold.order_id])).rows[0].payment_status,'paid');

    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${staff}'`);
    await assert.rejects(db.query("UPDATE public.orders SET payment_status='failed' WHERE id=$1",[hold.order_id]), { code:'42501' });
    await assert.rejects(db.query("SELECT public.update_commerce_fulfillment($1,'unfulfilled',null,'delivered',null)",[hold.order_id]), { code:'22023' });
    await db.query("SELECT public.update_commerce_fulfillment($1,'unfulfilled',null,'processing',null)",[hold.order_id]);
    assert.equal((await db.query('SELECT fulfilment_status,payment_status FROM public.orders WHERE id=$1',[hold.order_id])).rows[0].fulfilment_status,'processing');
    const report = (await db.query('SELECT public.read_commerce_report(30) AS data')).rows[0].data;
    assert.equal(report.orders,0);
    assert.equal(report.total_cents,0);
    const sandboxCustomer = (await db.query('SELECT * FROM public.read_commerce_customers(true)')).rows[0];
    assert.equal(sandboxCustomer.email,'buyer@example.invalid');
    assert.equal(Number(sandboxCustomer.spent_cents),1900);
    assert.deepEqual((await db.query('SELECT * FROM public.read_commerce_customers(false)')).rows,[]);

    await assert.rejects(db.query('SELECT public.read_commerce_report(365)'), { code:'22023' });
    await assert.rejects(db.query('SELECT public.release_expired_reservations()'), { code: '42501' });
    await db.exec('RESET ROLE; SET ROLE service_role');
    const pending = await quote(failureKey,[{...lines[0],quantity:1}]);
    await db.query("SELECT public.bind_sandbox_paypal_order($1,'LATEPAYPALORDER')",[failureKey]);
    await db.exec('RESET ROLE');
    await db.query("UPDATE public.inventory_reservations SET expires_at=now() - interval '1 second' WHERE order_id=$1",[pending.order_id]);
    await db.exec('SET ROLE service_role');
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,1);
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,0);
    const other = await quote('00000000-0000-4000-8000-000000000005',[{...lines[0],quantity:1}]);
    assert.equal(await settle('LATEPAYPALORDER', failureKey, pending.order_id, 'LATECAPTURE', pending.total_cents, 'USD', 'WH-LATE'),'stock_review');
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT reserved_quantity FROM public.inventory WHERE variant_id=$1',[first.variant_id])).rows[0].reserved_quantity,1);
    assert.equal((await db.query('SELECT status FROM public.inventory_reservations WHERE order_id=$1',[other.order_id])).rows[0].status,'active');
    assert.equal((await db.query('SELECT payment_status FROM public.orders WHERE id=$1',[pending.order_id])).rows[0].payment_status,'paid');
    assert.equal((await db.query('SELECT status FROM public.inventory_reservations WHERE order_id=$1',[pending.order_id])).rows[0].status,'expired');
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.inventory_movements WHERE movement_type='release'")).rows[0].n,1);
    if (concurrentClient) {
      const queryExpiry = 'SELECT public.release_expired_reservations() AS n';
      await concurrentClient.query('SET ROLE service_role');
      await db.query("UPDATE public.inventory_reservations SET expires_at=now()-interval '1 second' WHERE order_id=$1",[other.order_id]);
      await db.exec('SET ROLE service_role; BEGIN');
      assert.equal((await db.query(queryExpiry)).rows[0].n,1);
      const otherCleanup = concurrentClient.query(queryExpiry);
      await waitForBlock();
      await db.exec('COMMIT');
      assert.equal((await otherCleanup).rows[0].n,0);

      const concurrentKey = '00000000-0000-4000-8000-000000000006';
      const concurrent = await quote(concurrentKey,[{...lines[0],quantity:1}]);
      await db.query("SELECT public.bind_sandbox_paypal_order($1,'CONCURRENTORDER')",[concurrentKey]);
      await db.exec('RESET ROLE');
      await db.query("UPDATE public.inventory_reservations SET expires_at=now()-interval '1 second' WHERE order_id=$1",[concurrent.order_id]);
      await db.exec('SET ROLE service_role; BEGIN');
      assert.equal(await settle('CONCURRENTORDER',concurrentKey,concurrent.order_id,'CONCURRENTCAP',concurrent.total_cents,'USD',null),'paid');
      const cleanupDuringCapture = concurrentClient.query(queryExpiry);
      await waitForBlock();
      await db.exec('COMMIT');
      assert.equal((await cleanupDuringCapture).rows[0].n,0);

      await db.exec('RESET ROLE');
      await db.query('UPDATE public.inventory SET quantity=2 WHERE variant_id=$1',[first.variant_id]);
      await db.exec('SET ROLE service_role');
      const webhookKey = '00000000-0000-4000-8000-000000000007';
      const webhookOrder = await quote(webhookKey,[{...lines[0],quantity:1}]);
      await db.query("SELECT public.bind_sandbox_paypal_order($1,'WEBHOOKORDER')",[webhookKey]);
      await db.exec('BEGIN');
      assert.equal(await settle('WEBHOOKORDER',webhookKey,webhookOrder.order_id,'WEBHOOKCAP',webhookOrder.total_cents,'USD',null),'paid');
      const concurrentWebhook = concurrentClient.query(
        'SELECT public.reconcile_sandbox_paypal_capture($1,$2,$3,$4,$5,$6,$7) AS result',
        ['WEBHOOKORDER',webhookKey,webhookOrder.order_id,'WEBHOOKCAP',webhookOrder.total_cents,'USD','WH-CONCURRENT']
      );
      await waitForBlock();
      await db.exec('COMMIT; RESET ROLE');
      assert.equal((await concurrentWebhook).rows[0].result,'paid');
      assert.equal((await db.query("SELECT count(*)::int AS n FROM public.inventory_movements WHERE movement_type='sale'")).rows[0].n,3);
      assert.equal((await db.query("SELECT count(*)::int AS n FROM public.email_outbox WHERE order_id=$1",[webhookOrder.order_id])).rows[0].n,1);

      const expiryKey = '00000000-0000-4000-8000-000000000008';
      await db.exec('SET ROLE service_role');
      const expiringOrder = await quote(expiryKey,[{...lines[0],quantity:1}]);
      await db.query("SELECT public.bind_sandbox_paypal_order($1,'EXPIRYORDER')",[expiryKey]);
      await db.exec('RESET ROLE');
      await db.query("UPDATE public.inventory_reservations SET expires_at=now()-interval '1 second' WHERE order_id=$1",[expiringOrder.order_id]);
      await db.exec('SET ROLE service_role; BEGIN');
      assert.equal((await db.query(queryExpiry)).rows[0].n,1);
      const captureDuringExpiry = concurrentClient.query(
        'SELECT public.reconcile_sandbox_paypal_capture($1,$2,$3,$4,$5,$6,$7) AS result',
        ['EXPIRYORDER',expiryKey,expiringOrder.order_id,'EXPIRYCAP',expiringOrder.total_cents,'USD','WH-EXPIRY']
      );
      await waitForBlock();
      await db.exec('COMMIT; RESET ROLE');
      assert.equal((await captureDuringExpiry).rows[0].result,'stock_review');
      assert.equal((await db.query('SELECT quantity FROM public.inventory WHERE variant_id=$1',[first.variant_id])).rows[0].quantity,1);
    }
    await db.query(
      "INSERT INTO public.orders(order_number,customer_name,customer_email,customer_phone,subtotal_cents,total_cents,payment_status) VALUES ('LOCAL-REPORT-FIXTURE','Local fixture','report@example.invalid','',1300,1300,'paid')"
    );
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${staff}'`);
    const realReport = (await db.query('SELECT public.read_commerce_report(7) AS data')).rows[0].data;
    assert.equal(realReport.orders,1);
    assert.equal(realReport.paid,1);
    assert.equal(realReport.total_cents,1300);
    assert.equal(realReport.daily[realReport.today],1300);
    await db.exec('RESET ROLE');
    await db.query('UPDATE public.inventory SET quantity=reserved_quantity+101, reserved_quantity=reserved_quantity+101 WHERE variant_id=$1',[second.variant_id]);
    await db.query(
      "INSERT INTO public.inventory_reservations(variant_id,quantity,expires_at) SELECT $1,1,now()-interval '1 second' FROM generate_series(1,101)",
      [second.variant_id]
    );
    await db.exec('SET ROLE service_role');
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,100);
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,1);
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,0);
    console.log(`PASS ${checks} local PostgreSQL assertions`);
  } finally {
    await db.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
