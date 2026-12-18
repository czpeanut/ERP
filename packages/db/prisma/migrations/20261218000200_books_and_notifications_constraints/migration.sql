-- 書務的約束（Prisma 無法表達的部分），記錄於 docs/schema.md。

ALTER TABLE "books"
  ADD CONSTRAINT "books_grade_chk" CHECK ("grade" BETWEEN 1 AND 3),
  ADD CONSTRAINT "books_unit_price_chk" CHECK ("unitPrice" IS NULL OR "unitPrice" >= 0);

ALTER TABLE "book_order_lines"
  ADD CONSTRAINT "book_order_lines_quantity_chk" CHECK ("quantity" > 0);

ALTER TABLE "book_movements"
  ADD CONSTRAINT "book_movements_quantity_chk" CHECK (
    "quantity" <> 0 AND ("kind" = 'ISSUED' OR "quantity" > 0)
  );

-- 書庫進出紀錄只新增；唯一允許的修改是入庫結清時填入 settlementId（只能從空值填一次）
CREATE FUNCTION erp_book_movements_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ERP_CONFLICT: 書庫紀錄不可刪除' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."settlementId" IS NOT NULL
     OR NEW."settlementId" IS NULL
     OR (to_jsonb(NEW) - 'settlementId') <> (to_jsonb(OLD) - 'settlementId') THEN
    RAISE EXCEPTION 'ERP_CONFLICT: 書庫紀錄不可修改' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER book_movements_guard
  BEFORE UPDATE OR DELETE ON "book_movements"
  FOR EACH ROW EXECUTE FUNCTION erp_book_movements_guard();

-- 入庫結清紀錄不可修改或刪除
CREATE FUNCTION erp_book_settlements_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ERP_CONFLICT: 入庫結清紀錄不可修改' USING ERRCODE = 'check_violation';
END $$;

CREATE TRIGGER book_settlements_immutable
  BEFORE UPDATE OR DELETE ON "book_settlements"
  FOR EACH ROW EXECUTE FUNCTION erp_book_settlements_immutable();
