const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs');
const assert = require('node:assert/strict');

async function run() {
  const db = new PGlite();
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
    const lines = [{ variant_id:first.variant_id,quantity:2 }];
    await assert.rejects(db.query('SELECT public.create_sandbox_checkout_quote($1,$2,$3)',[key,JSON.stringify(lines),buyer]), { code:'42501' });
    await db.exec('RESET ROLE; SET ROLE service_role');
    const quote = async (id,items) => (await db.query('SELECT public.create_sandbox_checkout_quote($1,$2,$3) AS data',[id,JSON.stringify(items),buyer])).rows[0].data;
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
    await db.query("UPDATE public.orders SET payment_status='paid' WHERE id=$1",[hold.order_id]);
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${staff}'`);
    await assert.rejects(db.query("UPDATE public.orders SET payment_status='failed' WHERE id=$1",[hold.order_id]), { code:'42501' });
    await assert.rejects(db.query("SELECT public.update_commerce_fulfillment($1,'unfulfilled',null,'delivered',null)",[hold.order_id]), { code:'22023' });
    await db.query("SELECT public.update_commerce_fulfillment($1,'unfulfilled',null,'processing',null)",[hold.order_id]);
    assert.equal((await db.query('SELECT fulfilment_status,payment_status FROM public.orders WHERE id=$1',[hold.order_id])).rows[0].fulfilment_status,'processing');
    await assert.rejects(db.query('SELECT public.release_expired_reservations()'), { code: '42501' });
    await db.exec('RESET ROLE; SET ROLE service_role');
    const pending = await quote(failureKey,[{...lines[0],quantity:1}]);
    await db.exec('RESET ROLE');
    await db.query("UPDATE public.inventory_reservations SET expires_at=now() - interval '1 second' WHERE order_id=$1",[pending.order_id]);
    await db.exec('SET ROLE service_role');
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,1);
    assert.equal((await db.query('SELECT public.release_expired_reservations() AS n')).rows[0].n,0);
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT reserved_quantity FROM public.inventory WHERE variant_id=$1',[first.variant_id])).rows[0].reserved_quantity,2);
    assert.equal((await db.query('SELECT status FROM public.inventory_reservations WHERE order_id=$1',[pending.order_id])).rows[0].status,'expired');
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.inventory_movements WHERE movement_type='release'")).rows[0].n,1);
    console.log('PASS catalog visibility, staff access, SKU uniqueness, variant persistence, inventory version checks, atomic quote rollback, idempotent order and binding, fulfillment rules, and reservation expiry');
  } finally {
    await db.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
