"""Write myorbix-db/customer_orbix_schema.sql in SandMan style.

Source of the tables and columns: Digital-Loop/database/schema.sql (pulled at 3a27d83).
SandMan style (BaseEntity): pkey INT AUTO_INCREMENT, links named <table>_pkey,
created_on, created_by, last_updated_on, last_updated_by, version, deleted.
Digital Loop's own text id is kept as a unique `uid`.

Usage (from the myorbix-db folder):
    python tools/make_customer_schema.py customer_orbix_schema.sql
To change a table, edit its entry in TABLES below and run it again.
"""
import sys
from dataclasses import dataclass, field
from pathlib import Path

OUT = Path(sys.argv[1])

BASE = [
    "created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP",
    "created_by         VARCHAR(160)  NULL",
    "last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP",
    "last_updated_by    VARCHAR(160)  NULL",
    "version            INT           NOT NULL DEFAULT 0",
    "deleted            TINYINT(1)    NOT NULL DEFAULT 0",
]


@dataclass(frozen=True)
class Table:
    name: str
    comment: str
    uid: str | None = None            # type of the kept Digital Loop text id
    uid_scope: str | None = None      # None = unique on its own, else unique with this column
    line_required: bool = True
    parent: tuple[str, str] | None = None   # (column, referenced table), ON DELETE CASCADE
    cols: list[str] = field(default_factory=list)
    keys: list[str] = field(default_factory=list)


D = ("design_pkey", "design")
DPER = "design_pkey"

TABLES = [
    Table("design", "One loop of a line per process (sand, melting, ...): a draft kept by autosave, and its published version.",
          uid="VARCHAR(40)",
          cols=["process_key        VARCHAR(40)   NOT NULL DEFAULT 'sand'  -- MyOrbix: which loop of the line (sand, melting, ...)",
                "name               VARCHAR(200)  NOT NULL",
                "status             VARCHAR(20)   NOT NULL",
                "published_version_pkey INT       NULL  -- design_version.pkey; no FK (the two tables point at each other)",
                "draft_layout       LONGTEXT      NULL  -- MyOrbix: the working copy, overwritten by autosave",
                "draft_saved_on     DATETIME      NULL",
                "draft_saved_by     VARCHAR(160)  NULL",
                "live_process       VARCHAR(40)   AS (IF(deleted = 0, process_key, NULL)) STORED  -- one live loop per process per line"],
          keys=["UNIQUE KEY design_per_line_process (customer_pkey, foundry_line_pkey, live_process)",
                "KEY design_by_line (customer_pkey, foundry_line_pkey, status)",
                "CONSTRAINT ck_design_status CHECK (status IN ('draft', 'published', 'archived'))"]),
    Table("design_version", "Every saved version of a design, never changed once written. layout = the whole drawing as JSON.",
          uid="VARCHAR(40)", parent=D,
          cols=["version_no         INT           NOT NULL  -- Digital Loop: version",
                "layout             LONGTEXT      NOT NULL",
                "note               VARCHAR(500)  NULL"],
          keys=["UNIQUE KEY version_per_design (design_pkey, version_no)"]),
    Table("design_tag", "One row per reading (tag) on a piece of equipment in a version.",
          parent=("design_version_pkey", "design_version"),
          cols=["node_id            VARCHAR(120)  NOT NULL",
                "data_tag           VARCHAR(200)  NOT NULL"],
          keys=["UNIQUE KEY tag_per_version (design_version_pkey, node_id, data_tag)",
                "KEY tag_lookup (data_tag)"]),
    Table("audit_log", "Who changed what, and when (created_by = who, created_on = when). Counts and ids only.",
          uid="VARCHAR(40)", line_required=False,
          cols=["action             VARCHAR(80)   NOT NULL",
                "entity             VARCHAR(40)   NOT NULL",
                "entity_id          VARCHAR(80)   NULL",
                "detail             TEXT          NULL"],
          keys=["KEY audit_by_entity (entity, entity_id, created_on)"]),
    Table("sop_file", "An SOP document uploaded against a process (the file itself is on disk).",
          uid="VARCHAR(80)", parent=D,
          cols=["name               VARCHAR(255)  NOT NULL",
                "mime               VARCHAR(160)  NOT NULL",
                "bytes              INT           NOT NULL"]),
    Table("sop", "The written procedure of one process in a loop.",
          uid="VARCHAR(40)", parent=D,
          cols=["process_id         VARCHAR(80)   NOT NULL",
                "process_name       VARCHAR(255)  NOT NULL DEFAULT ''",
                "no                 VARCHAR(80)   NOT NULL DEFAULT ''",
                "title              VARCHAR(255)  NOT NULL DEFAULT ''",
                "sop_version        VARCHAR(40)   NOT NULL DEFAULT '1.0'  -- Digital Loop: version",
                "status             VARCHAR(40)   NOT NULL DEFAULT 'Draft'",
                "owner              VARCHAR(160)  NOT NULL DEFAULT ''",
                "approver           VARCHAR(160)  NOT NULL DEFAULT ''",
                "effective_on       DATE          NULL",
                "review_months      INT           NULL",
                "purpose            TEXT          NULL",
                "scope              TEXT          NULL",
                "roles              JSON          NULL",
                "ppe                JSON          NULL",
                "prestart           JSON          NULL",
                "refs               JSON          NULL",
                "revisions          JSON          NULL"],
          keys=["UNIQUE KEY sop_one_per_process (design_pkey, process_id)"]),
    Table("sop_step", "The numbered steps of one procedure, in order.",
          parent=("sop_pkey", "sop"),
          cols=["ordinal            INT           NOT NULL",
                "text               TEXT          NOT NULL",
                "key_point          VARCHAR(255)  NOT NULL DEFAULT ''",
                "critical           TINYINT(1)    NOT NULL DEFAULT 0",
                "param              VARCHAR(160)  NULL"],
          keys=["UNIQUE KEY step_order (sop_pkey, ordinal)"]),
    Table("sop_reaction", "The reaction plan: what to do when a check fails, and who to tell.",
          parent=("sop_pkey", "sop"),
          cols=["ordinal            INT           NOT NULL",
                "cond               TEXT          NOT NULL",
                "action             TEXT          NOT NULL",
                "escalate           VARCHAR(255)  NOT NULL DEFAULT ''"],
          keys=["UNIQUE KEY reaction_order (sop_pkey, ordinal)"]),
    Table("alarm_event", "Each time a reading left its limits: the value, when it came back, who acknowledged it.",
          uid="VARCHAR(40)", parent=D,
          cols=["tag_id             VARCHAR(120)  NOT NULL",
                "equipment          VARCHAR(160)  NULL",
                "severity           TINYINT       NOT NULL  -- 1 advisory, 2 warning, 3 critical",
                "message            VARCHAR(500)  NULL",
                "value              DOUBLE        NULL",
                "unit               VARCHAR(40)   NULL",
                "raised_at          DATETIME      NOT NULL",
                "returned_at        DATETIME      NULL",
                "acked_at           DATETIME      NULL",
                "acked_by           VARCHAR(160)  NULL"],
          keys=["KEY alarm_by_line (customer_pkey, foundry_line_pkey, raised_at)",
                "KEY alarm_by_design (design_pkey, raised_at)"]),
    Table("table_filter", "Which tables of a database are offered when linking a reading. scope = 'customer:<customer_pkey>' or 'conn:<db_connection uid>'.",
          line_required=False,
          cols=["scope              VARCHAR(160)  NOT NULL",
                "tables             TEXT          NOT NULL  -- JSON list of table names"],
          keys=["UNIQUE KEY filter_scope (scope)"]),
    Table("db_connection", "A plant database added in the studio. password, tunnel_private_key and tunnel_passphrase are encrypted (AES-256-GCM, key from the environment).",
          uid="VARCHAR(40)", line_required=False,
          cols=["label              VARCHAR(160)  NOT NULL",
                "engine             VARCHAR(20)   NOT NULL",
                "host               VARCHAR(255)  NOT NULL",
                "port               INT           NOT NULL",
                "database_name      VARCHAR(160)  NOT NULL",
                "username           VARCHAR(160)  NOT NULL",
                "password           TEXT          NULL",
                "use_tls            TINYINT(1)    NOT NULL DEFAULT 0",
                "tunnel_host        VARCHAR(255)  NULL",
                "tunnel_port        INT           NULL",
                "tunnel_user        VARCHAR(160)  NULL",
                "tunnel_private_key TEXT          NULL",
                "tunnel_public_key  TEXT          NULL",
                "tunnel_passphrase  TEXT          NULL",
                "last_tested_at     DATETIME      NULL",
                "last_test_ok       TINYINT(1)    NULL",
                "last_test_error    VARCHAR(500)  NULL"],
          keys=["UNIQUE KEY connection_label_per_customer (customer_pkey, label)"]),
    Table("equipment_card", "One row per piece of equipment, and the QR code that opens its page.",
          uid="VARCHAR(40)", parent=D,
          cols=["equip_key          VARCHAR(80)   NOT NULL",
                "tag                VARCHAR(160)  NOT NULL",
                "equip_type         VARCHAR(80)   NOT NULL",
                "description        VARCHAR(300)  NULL",
                "qr_token           VARCHAR(64)   NOT NULL",
                "retired_at         DATETIME      NULL"],
          keys=["UNIQUE KEY card_token (qr_token)",
                "UNIQUE KEY card_per_equipment (design_pkey, equip_key)",
                "KEY card_by_tag (design_pkey, tag)"]),
    Table("tag_reading", "The last real value read for each linked reading (never simulated).",
          parent=D,
          cols=["tag_id             VARCHAR(160)  NOT NULL",
                "num_value          DOUBLE        NULL",
                "text_value         VARCHAR(200)  NULL",
                "recorded_at        VARCHAR(60)   NULL  -- the time as the plant database gave it",
                "read_at            DATETIME      NOT NULL"],
          keys=["UNIQUE KEY reading_per_tag (design_pkey, tag_id)"]),
    Table("alert_ticket", "One ticket. ticket_no (TK-0007) comes from alert_counter.",
          uid="VARCHAR(40)", uid_scope=DPER, parent=D,
          cols=["ticket_no          VARCHAR(40)   NOT NULL",
                "alert_key          VARCHAR(200)  NULL",
                "status             VARCHAR(16)   NOT NULL",
                "equip_key          VARCHAR(80)   NULL",
                "owner              VARCHAR(160)  NULL",
                "doc                LONGTEXT      NOT NULL",
                "rev                INT           NOT NULL DEFAULT 1"],
          keys=["UNIQUE KEY ticket_number (design_pkey, ticket_no)",
                "KEY ticket_by_alert (design_pkey, alert_key, status)"]),
    Table("alert_day", "Per alert, the days it was active and for how long.",
          parent=D,
          cols=["alert_key          VARCHAR(200)  NOT NULL",
                "doc                MEDIUMTEXT    NOT NULL"],
          keys=["UNIQUE KEY day_per_alert (design_pkey, alert_key)"]),
    Table("alert_event", "Engineered alerts that fired: when, the values, which teams were told, when it cleared.",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["rule_id            VARCHAR(80)   NOT NULL",
                "started_at         DATETIME      NOT NULL",
                "cleared_at         DATETIME      NULL",
                "doc                TEXT          NOT NULL"],
          keys=["KEY event_by_time (design_pkey, started_at)",
                "KEY event_open (design_pkey, rule_id, cleared_at)"]),
    Table("alert_mail", "Every alert / ticket e-mail queued, and what happened to it.",
          uid="VARCHAR(60)", uid_scope=DPER, parent=D,
          cols=["alert_key          VARCHAR(200)  NULL",
                "subject            VARCHAR(300)  NULL",
                "status             VARCHAR(200)  NULL",
                "queued_at          DATETIME      NOT NULL",
                "doc                TEXT          NOT NULL"],
          keys=["KEY mail_by_time (design_pkey, queued_at)"]),
    Table("alert_counter", "The ticket number sequence of a loop.",
          parent=D,
          cols=["ticket_seq         INT           NOT NULL DEFAULT 0"],
          keys=["UNIQUE KEY counter_per_design (design_pkey)"]),
    Table("category_card", "A category QR sticker (e.g. Lab, Melting): a named list of readings with its own token.",
          uid="VARCHAR(40)", parent=D,
          cols=["cat_key            VARCHAR(80)   NOT NULL",
                "name               VARCHAR(160)  NOT NULL",
                "color              VARCHAR(20)   NULL",
                "description        VARCHAR(300)  NULL",
                "tags               TEXT          NOT NULL  -- JSON list of reading ids",
                "qr_token           VARCHAR(64)   NOT NULL",
                "retired_at         DATETIME      NULL"],
          keys=["UNIQUE KEY category_token (qr_token)",
                "UNIQUE KEY category_per_loop (design_pkey, cat_key)"]),
    Table("kpi_doc", "Equipment KPI documents. scope = 'loop:<design uid>' or 'customer:<customer_pkey>' (formula library).",
          line_required=False,
          cols=["scope              VARCHAR(80)   NOT NULL",
                "path               VARCHAR(200)  NOT NULL",
                "doc                LONGTEXT      NOT NULL",
                "last_updated_by_name VARCHAR(200) NULL"],
          keys=["UNIQUE KEY kpi_path (scope, path)"]),
    Table("trace_booking_cache", "The last good read of a loop's production booking, shown while a new read comes in.",
          parent=D,
          cols=["runs               MEDIUMTEXT    NOT NULL",
                "read_at            DATETIME      NOT NULL  -- Digital Loop: milliseconds number"],
          keys=["UNIQUE KEY cache_per_design (design_pkey)"]),
    Table("trace_config", "Component traceability settings of a loop: source, settings, look, consumption.",
          parent=D,
          cols=["source             TEXT          NULL",
                "settings           TEXT          NULL",
                "look               TEXT          NULL",
                "consumption        TEXT          NULL"],
          keys=["UNIQUE KEY trace_per_design (design_pkey)"]),
    Table("maint_head", "Maintenance: the change counter of a loop.",
          parent=D,
          cols=["rev                BIGINT        NOT NULL DEFAULT 0"],
          keys=["UNIQUE KEY head_per_design (design_pkey)"]),
    Table("maint_equipment", "Maintenance: equipment register (tag, name, area, criticality A/B/C). data = the full record as JSON.",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["tag                VARCHAR(160)  NULL",
                "name               VARCHAR(200)  NULL",
                "area               VARCHAR(160)  NULL",
                "crit               VARCHAR(4)    NULL",
                "data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_equipment_rev (design_pkey, rev)"]),
    Table("maint_plan", "Maintenance: PM plans (task, equipment, trigger, priority).",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["eq_uid             VARCHAR(80)   NULL  -- maint_equipment.uid (Digital Loop: eq_id)",
                "task               VARCHAR(300)  NULL",
                "priority           VARCHAR(12)   NULL",
                "data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_plan_rev (design_pkey, rev)",
                "KEY maint_plan_eq (design_pkey, eq_uid)"]),
    Table("maint_work_order", "Maintenance: work orders. stage 0 Planned .. 6 Closed, below 0 Cancelled. Spare-part lines are in data.",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["num                VARCHAR(40)   NULL",
                "kind               VARCHAR(40)   NULL",
                "plan_uid           VARCHAR(80)   NULL  -- maint_plan.uid (Digital Loop: plan_id)",
                "eq_uid             VARCHAR(80)   NULL  -- maint_equipment.uid (Digital Loop: eq_id)",
                "stage              SMALLINT      NULL",
                "priority           VARCHAR(12)   NULL",
                "due                DATE          NULL",
                "planned            DATE          NULL",
                "data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_work_order_rev (design_pkey, rev)",
                "KEY maint_work_order_stage (design_pkey, stage)",
                "KEY maint_work_order_eq (design_pkey, eq_uid)"]),
    Table("maint_stock", "Maintenance: store stock per SAP code, when the loop has no shared inventory.",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["name               VARCHAR(200)  NULL",
                "on_hand            DOUBLE        NULL",
                "reserved           DOUBLE        NULL",
                "data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_stock_rev (design_pkey, rev)"]),
    Table("maint_role", "Maintenance: a person's role in the module (uid = their user name).",
          uid="VARCHAR(160)", uid_scope=DPER, parent=D,
          cols=["role               VARCHAR(80)   NULL",
                "data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_role_rev (design_pkey, rev)"]),
    Table("maint_member", "Maintenance: everyone who has opened the module (uid = their user name).",
          uid="VARCHAR(160)", uid_scope=DPER, parent=D,
          cols=["name               VARCHAR(200)  NULL",
                "data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_member_rev (design_pkey, rev)"]),
    Table("maint_setting", "Maintenance: settings documents (main, matcheck, roles, npd).",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["data               MEDIUMTEXT    NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_setting_rev (design_pkey, rev)"]),
    Table("maint_store", "Maintenance: shared inventory and master data (orbix-mnt-v2) and the last stock check (orbix-matcheck).",
          uid="VARCHAR(80)", uid_scope=DPER, parent=D,
          cols=["data               LONGTEXT      NOT NULL",
                "rev                BIGINT        NOT NULL"],
          keys=["KEY maint_store_rev (design_pkey, rev)"]),
    Table("maint_file", "Maintenance: uploaded pictures and documents (created_by = who uploaded).",
          uid="VARCHAR(40)", uid_scope=DPER, parent=D,
          cols=["name               VARCHAR(255)  NULL",
                "content_type       VARCHAR(120)  NOT NULL",
                "size_bytes         INT           NOT NULL",
                "body               LONGBLOB      NOT NULL"]),
]

HEADER = """-- =====================================================================================
-- MyOrbix customer database: <customername>_orbix   (one per customer)
-- -------------------------------------------------------------------------------------
-- Run once in each customer's own database when the customer is created, the way
-- SandMan builds <name>_sandman. The tables and columns come from
-- Digital-Loop/database/schema.sql (pulled at 3a27d83), written in SandMan style.
-- The Digital-Loop file itself is unchanged.
--
-- SandMan style (as SandMan's BaseEntity), on every table:
--   pkey            INT AUTO_INCREMENT primary key
--   <table>_pkey    links between tables (real foreign keys)
--   created_on, created_by, last_updated_on, last_updated_by, version, deleted
--   times as DATETIME (Digital Loop kept them as text)
--
-- Links to the customer and the line, on every table:
--   customer_pkey      orbix_dev.customers.pkey. Another database, so the app keeps
--                      this link; MySQL cannot enforce it across databases.
--   foundry_line_pkey  foundry_line.pkey in this database (real foreign key).
--                      Required, except on audit_log, table_filter, kpi_doc and
--                      db_connection, whose rows can be for the whole customer.
--
-- Changes from Digital Loop:
--   * Digital Loop's text id (dsg_..., ver_...) is kept as `uid` (unique), so the
--     studio, QR stickers and tickets keep working while the code moves to pkey.
--   * design_id / version_id / sop_id  ->  design_pkey / design_version_pkey / sop_pkey
--   * foundry_id / line_id (and the name copies on design) -> customer_pkey / foundry_line_pkey
--   * created_at -> created_on, updated_at -> last_updated_on,
--     created_by / uploaded_by -> created_by, updated_by -> last_updated_by
--   * Renamed to avoid SandMan's `version` column: design_version.version -> version_no,
--     sop.version -> sop_version. eq_id / plan_id -> eq_uid / plan_uid.
--   * Removed: launch_ticket and foundry_info (SandMan hand-off only). asset is in the
--     central orbix_dev (one catalogue for every customer).
--   * New: foundry_line, as SandMan's foundry_line.
--
-- Engine: MySQL 8.0.16 or later. Draft for review, 21 Dec 2026.
-- Not yet run against any server.
-- =====================================================================================

"""

ENGINE = ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;"


def format_body(out: list[str]) -> str:
    """Join column lines; a trailing "-- comment" goes after the comma, not before it."""
    body = []
    for i, ln in enumerate(out):
        comma = "," if i < len(out) - 1 else ""
        if "  -- " in ln:
            code, note = ln.split("  -- ", 1)
            body.append(f"  {code.rstrip()}{comma}  -- {note}")
        else:
            body.append(f"  {ln}{comma}")
    return "\n".join(body)


def foundry_line() -> str:
    lines = ["pkey               INT           NOT NULL AUTO_INCREMENT",
             "customer_pkey      INT           NOT NULL  -- orbix_dev.customers.pkey",
             "name               VARCHAR(160)  NOT NULL",
             "description        VARCHAR(500)  NULL",
             "is_active          TINYINT(1)    NOT NULL DEFAULT 1",
             *BASE,
             "PRIMARY KEY (pkey)",
             "UNIQUE KEY line_name_per_customer (customer_pkey, name)"]
    return ("-- A production line of the customer (SandMan: foundry_line, keyed by customer_pkey).\n"
            "-- A customer has many lines. SandMan's sand-plant settings columns are left out.\n"
            "CREATE TABLE IF NOT EXISTS foundry_line (\n" + format_body(lines) + "\n" + ENGINE + "\n")


def render(t: Table) -> str:
    out = ["pkey               INT           NOT NULL AUTO_INCREMENT"]
    if t.uid:
        out.append(f"uid                {t.uid:<13} NOT NULL  -- Digital Loop's own id")
    out.append("customer_pkey      INT           NOT NULL  -- orbix_dev.customers.pkey")
    null = "NOT NULL" if t.line_required else "NULL    "
    out.append(f"foundry_line_pkey  INT           {null}  -- foundry_line.pkey")
    if t.parent:
        out.append(f"{t.parent[0]:<18} INT           NOT NULL  -- {t.parent[1]}.pkey")
    out += t.cols
    out += BASE
    out.append("PRIMARY KEY (pkey)")
    if t.uid:
        scope = f"{t.uid_scope}, " if t.uid_scope else ""
        out.append(f"UNIQUE KEY {t.name}_uid ({scope}uid)")
    out += t.keys
    out.append(f"KEY {t.name}_by_customer_line (customer_pkey, foundry_line_pkey)")
    out.append(f"CONSTRAINT fk_{t.name}_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)")
    if t.parent:
        out.append(f"CONSTRAINT fk_{t.name}_{t.parent[1]} FOREIGN KEY ({t.parent[0]}) "
                   f"REFERENCES {t.parent[1]} (pkey) ON DELETE CASCADE")
    return f"-- {t.comment}\nCREATE TABLE IF NOT EXISTS {t.name} (\n" + format_body(out) + "\n" + ENGINE + "\n"


def main() -> None:
    parts = [HEADER, foundry_line()] + [render(t) for t in TABLES]
    OUT.write_text("\n".join(parts), encoding="utf-8")
    print(len(TABLES) + 1, "tables written")


if __name__ == "__main__":
    main()
