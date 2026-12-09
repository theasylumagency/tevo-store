ALTER TABLE orders ADD COLUMN shipment_snapshot jsonb;
--> statement-breakpoint
ALTER TABLE showcase_checkouts ADD COLUMN delivery_checked_at timestamptz;
--> statement-breakpoint
ALTER TABLE staff_accounts
 ADD COLUMN delivery_email text,
 ADD COLUMN delivery_mode text NOT NULL DEFAULT 'exceptions' CHECK (delivery_mode IN ('off','exceptions','all'));
--> statement-breakpoint
ALTER TABLE store_catalogs ADD COLUMN delivery_owner uuid REFERENCES staff_accounts(id);
--> statement-breakpoint
UPDATE store_catalogs c SET delivery_owner=s.id
FROM (SELECT DISTINCT ON(store_id) store_id,id FROM staff_accounts WHERE status='active' AND role='admin' ORDER BY store_id,id) s
WHERE c.store_id=s.store_id AND 1=(SELECT count(*) FROM staff_accounts a WHERE a.store_id=c.store_id AND a.status='active' AND a.role='admin');
--> statement-breakpoint
CREATE FUNCTION guard_delivery_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.status <> 'active' OR NEW.role <> 'admin' OR NEW.store_id <> OLD.store_id THEN
    IF EXISTS (SELECT FROM store_catalogs WHERE delivery_owner=OLD.id) THEN
      RAISE EXCEPTION 'Transfer delivery responsibility before modifying this account.';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER staff_delivery_owner BEFORE UPDATE OR DELETE ON staff_accounts FOR EACH ROW EXECUTE FUNCTION guard_delivery_owner();
--> statement-breakpoint
CREATE FUNCTION validate_delivery_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.delivery_owner IS NOT NULL AND NEW.delivery_owner IS NULL THEN
    RAISE EXCEPTION 'Delivery responsibility must be transferred.';
  END IF;
  IF NEW.delivery_owner IS NOT NULL AND NOT EXISTS (SELECT FROM staff_accounts
    WHERE id=NEW.delivery_owner AND store_id=NEW.store_id AND status='active' AND role='admin' FOR UPDATE) THEN
    RAISE EXCEPTION 'Active administrator of this store required.';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER store_delivery_owner BEFORE UPDATE OF delivery_owner ON store_catalogs
FOR EACH ROW EXECUTE FUNCTION validate_delivery_owner();
--> statement-breakpoint
ALTER TABLE notifications ADD COLUMN shipment_meta jsonb;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN pickup_point jsonb;
