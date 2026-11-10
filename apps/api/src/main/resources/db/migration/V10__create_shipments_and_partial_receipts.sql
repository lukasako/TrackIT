CREATE SEQUENCE trackit.shipment_code_sequence;
CREATE TABLE trackit.shipments (
    id UUID PRIMARY KEY,
    code VARCHAR(80) NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    delivery_method VARCHAR(32) NOT NULL CHECK (delivery_method IN ('SHIPMENT', 'OFFICE_PICKUP')),
    status VARCHAR(32) NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'PREPARING', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED')),
    direction VARCHAR(32) NOT NULL CHECK (direction IN ('OUTBOUND', 'RETURN')),
    purpose VARCHAR(32) NOT NULL CHECK (purpose IN ('ONBOARDING', 'ASSET_CHANGE', 'NEW_ASSET', 'EXTRA_ASSET', 'OFFBOARDING')),
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    created_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    origin_location_id UUID NOT NULL REFERENCES trackit.locations(id) ON DELETE RESTRICT,
    destination_location_id UUID NOT NULL REFERENCES trackit.locations(id) ON DELETE RESTRICT,
    request_id UUID REFERENCES trackit.requests(id) ON DELETE RESTRICT,
    tracking_number VARCHAR(160),
    expected_delivery_date DATE,
    delivered_at TIMESTAMPTZ,
    comments TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL CHECK (updated_at >= created_at),
    CONSTRAINT shipment_delivery_check CHECK (
        (status = 'DELIVERED' AND delivered_at IS NOT NULL AND delivered_at >= created_at)
        OR (status <> 'DELIVERED' AND delivered_at IS NULL)
    ),
    CONSTRAINT shipment_pickup_check CHECK (delivery_method <> 'OFFICE_PICKUP' OR (tracking_number IS NULL AND status <> 'IN_TRANSIT')),
    CONSTRAINT shipment_purpose_direction_check CHECK (
        (purpose = 'OFFBOARDING' AND direction = 'RETURN')
        OR (purpose IN ('ONBOARDING', 'NEW_ASSET', 'EXTRA_ASSET') AND direction = 'OUTBOUND')
        OR purpose = 'ASSET_CHANGE'
    )
);
CREATE INDEX shipment_user_created_idx ON trackit.shipments(user_id, created_at, id);
CREATE INDEX shipment_status_expected_idx ON trackit.shipments(status, expected_delivery_date);
CREATE INDEX shipment_request_idx ON trackit.shipments(request_id) WHERE request_id IS NOT NULL;

CREATE TABLE trackit.shipment_assets (
    id UUID PRIMARY KEY,
    shipment_id UUID NOT NULL REFERENCES trackit.shipments(id) ON DELETE RESTRICT,
    asset_id UUID NOT NULL REFERENCES trackit.assets(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE(shipment_id, asset_id),
    UNIQUE(id, shipment_id)
);
CREATE INDEX shipment_asset_asset_idx ON trackit.shipment_assets(asset_id);

CREATE TABLE trackit.shipment_receipts (
    id UUID PRIMARY KEY,
    shipment_id UUID NOT NULL REFERENCES trackit.shipments(id) ON DELETE RESTRICT,
    received_at TIMESTAMPTZ NOT NULL,
    recorded_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    notes TEXT,
    UNIQUE(id, shipment_id)
);
CREATE INDEX shipment_receipt_date_idx ON trackit.shipment_receipts(shipment_id, received_at, id);

CREATE TABLE trackit.shipment_receipt_items (
    id UUID PRIMARY KEY,
    receipt_id UUID NOT NULL,
    shipment_id UUID NOT NULL REFERENCES trackit.shipments(id) ON DELETE RESTRICT,
    shipment_asset_id UUID NOT NULL UNIQUE,
    condition VARCHAR(32) NOT NULL CHECK (condition IN ('NEW', 'GOOD', 'FAIR', 'POOR')),
    notes TEXT,
    FOREIGN KEY(receipt_id, shipment_id) REFERENCES trackit.shipment_receipts(id, shipment_id) ON DELETE RESTRICT,
    FOREIGN KEY(shipment_asset_id, shipment_id) REFERENCES trackit.shipment_assets(id, shipment_id) ON DELETE RESTRICT
);
CREATE INDEX shipment_receipt_item_receipt_idx ON trackit.shipment_receipt_items(receipt_id, shipment_id);

CREATE TABLE trackit.lifecycle_shipments (
    id UUID PRIMARY KEY,
    lifecycle_id UUID NOT NULL REFERENCES trackit.employee_lifecycles(id) ON DELETE RESTRICT,
    shipment_id UUID NOT NULL REFERENCES trackit.shipments(id) ON DELETE RESTRICT,
    UNIQUE(lifecycle_id, shipment_id)
);
CREATE INDEX lifecycle_shipment_shipment_idx ON trackit.lifecycle_shipments(shipment_id);

CREATE FUNCTION trackit.asset_reserved_in_shipment(asset UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM trackit.shipment_assets sa JOIN trackit.shipments s ON s.id = sa.shipment_id
        WHERE sa.asset_id = asset AND s.status NOT IN ('DELIVERED', 'CANCELLED')
            AND NOT EXISTS (SELECT 1 FROM trackit.shipment_receipt_items ri WHERE ri.shipment_asset_id = sa.id)
    );
$$;

CREATE FUNCTION trackit.check_shipment_asset_reservation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    PERFORM id FROM trackit.assets WHERE id = NEW.asset_id FOR UPDATE;
    IF EXISTS (
        SELECT 1 FROM trackit.shipment_assets sa JOIN trackit.shipments s ON s.id = sa.shipment_id
        WHERE sa.asset_id = NEW.asset_id AND sa.id <> NEW.id AND s.status NOT IN ('DELIVERED', 'CANCELLED')
            AND NOT EXISTS (SELECT 1 FROM trackit.shipment_receipt_items ri WHERE ri.shipment_asset_id = sa.id)
    ) THEN
        RAISE EXCEPTION 'Asset is reserved in another shipment' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER shipment_asset_reservation_check BEFORE INSERT OR UPDATE ON trackit.shipment_assets
FOR EACH ROW EXECUTE FUNCTION trackit.check_shipment_asset_reservation();

CREATE FUNCTION trackit.check_assignment_shipment_reservation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' OR NEW.asset_id IS DISTINCT FROM OLD.asset_id OR NEW.returned_at IS DISTINCT FROM OLD.returned_at THEN
        PERFORM id FROM trackit.assets WHERE id = NEW.asset_id FOR UPDATE;
        IF trackit.asset_reserved_in_shipment(NEW.asset_id) THEN
            RAISE EXCEPTION 'Asset movement requires completing its shipment receipt first' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER assignment_shipment_reservation_check BEFORE INSERT OR UPDATE OF asset_id, returned_at ON trackit.asset_assignments
FOR EACH ROW EXECUTE FUNCTION trackit.check_assignment_shipment_reservation();

CREATE FUNCTION trackit.check_lifecycle_shipment_user() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    process_user UUID;
    shipment_user UUID;
BEGIN
    SELECT user_id INTO process_user FROM trackit.employee_lifecycles WHERE id = NEW.lifecycle_id;
    SELECT user_id INTO shipment_user FROM trackit.shipments WHERE id = NEW.shipment_id;
    IF process_user IS NOT NULL AND shipment_user IS NOT NULL AND process_user <> shipment_user THEN
        RAISE EXCEPTION 'Shipment and lifecycle must belong to the same user' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER lifecycle_shipment_user_check BEFORE INSERT OR UPDATE ON trackit.lifecycle_shipments
FOR EACH ROW EXECUTE FUNCTION trackit.check_lifecycle_shipment_user();

CREATE FUNCTION trackit.check_shipment_state() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    total INTEGER;
    received INTEGER;
BEGIN
    IF NEW.status = OLD.status THEN RETURN NEW; END IF;
    IF NOT (
        (OLD.status = 'PENDING' AND NEW.status IN ('APPROVED', 'CANCELLED')) OR
        (OLD.status = 'APPROVED' AND NEW.status IN ('PREPARING', 'CANCELLED')) OR
        (OLD.status = 'PREPARING' AND (NEW.status = 'CANCELLED' OR
            (NEW.delivery_method = 'SHIPMENT' AND NEW.status = 'IN_TRANSIT') OR
            (NEW.delivery_method = 'OFFICE_PICKUP' AND NEW.status IN ('PARTIALLY_DELIVERED', 'DELIVERED')))) OR
        (OLD.status = 'IN_TRANSIT' AND NEW.status IN ('PARTIALLY_DELIVERED', 'DELIVERED')) OR
        (OLD.status = 'PARTIALLY_DELIVERED' AND NEW.status = 'DELIVERED')
    ) THEN RAISE EXCEPTION 'Invalid shipment transition' USING ERRCODE = '23514'; END IF;
    SELECT count(*) INTO total FROM trackit.shipment_assets WHERE shipment_id=NEW.id;
    SELECT count(*) INTO received FROM trackit.shipment_receipt_items WHERE shipment_id=NEW.id;
    IF (NEW.status = 'DELIVERED' AND (total = 0 OR received <> total)) OR
       (NEW.status = 'PARTIALLY_DELIVERED' AND (received = 0 OR received >= total)) OR
       (NEW.status = 'CANCELLED' AND received > 0) THEN
        RAISE EXCEPTION 'Shipment state does not match actual receipts' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER shipment_state_check BEFORE UPDATE OF status ON trackit.shipments
FOR EACH ROW EXECUTE FUNCTION trackit.check_shipment_state();

CREATE FUNCTION trackit.shipment_can_receive(shipment UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT status = 'PARTIALLY_DELIVERED' OR
        (delivery_method = 'OFFICE_PICKUP' AND status = 'PREPARING') OR
        (delivery_method = 'SHIPMENT' AND status = 'IN_TRANSIT')
    FROM trackit.shipments WHERE id = shipment;
$$;
CREATE FUNCTION trackit.check_shipment_receipt() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    creation TIMESTAMPTZ;
BEGIN
    SELECT created_at INTO creation FROM trackit.shipments WHERE id=NEW.shipment_id FOR UPDATE;
    IF creation IS NOT NULL THEN
        IF NOT trackit.shipment_can_receive(NEW.shipment_id) THEN
            RAISE EXCEPTION 'Shipment is not ready for a receipt' USING ERRCODE = '23514';
        END IF;
        IF TG_TABLE_NAME = 'shipment_receipts' THEN
            IF NEW.received_at < creation THEN
                RAISE EXCEPTION 'Receipt cannot predate shipment creation' USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER shipment_receipt_state_check BEFORE INSERT ON trackit.shipment_receipts
FOR EACH ROW EXECUTE FUNCTION trackit.check_shipment_receipt();
CREATE TRIGGER shipment_receipt_item_state_check BEFORE INSERT ON trackit.shipment_receipt_items
FOR EACH ROW EXECUTE FUNCTION trackit.check_shipment_receipt();
