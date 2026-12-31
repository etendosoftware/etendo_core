---
title: Hibernate 6 & Jakarta Migration Guide for Modules
tags:
  - Hibernate 6
  - Jakarta EE
  - Module Migration
  - DAL
  - Restrictions
  - API Changes
---

# Hibernate 6 & Jakarta Migration Guide for Modules

## Overview

Starting from **Etendo 27**, the platform has been upgraded from **Hibernate 5.x** to **Hibernate 6.x** and from **Java EE (javax.\*)** to **Jakarta EE (jakarta.\*)**. While the Etendo Core has already been migrated, custom modules must be updated to compile and run correctly against the new stack.

This guide documents each breaking change and provides the exact replacement to apply in your module's code.

!!! info "Apply changes incrementally"
    Each section below is independent. Work through them one by one and recompile after each change to catch errors early.

Every entry is classified on three axes:

- **When it breaks:** *Compile* (build time) or *Runtime* (including `update.database`).
- **When to apply it:** *Pre* (can be done before the upgrade, on the current stack) or *Post* (only after the upgrade).
- **How:** *Automatic* (upgrade task or recipe) or *Assisted* (a tool or agent plus developer review).

---

Entries are grouped by area. Each one has a fixed ID made of its group's letter and a number:

- **Environment and module upgrade:** M (module build and packaging), S (server installation and configuration), P (PostgreSQL 18).
- **Code changes:** Q (Criteria API), H (HQL, native queries and Hibernate APIs), R (runtime behavior changes), A (Java 25 APIs), D (reports, JasperReports 7), J (Jakarta EE), T (tests).

---

## Module build and packaging

### M1. Project `build.gradle`: core version and Etendo Gradle plugins 27.1.0

**When it breaks:** Compile · **When:** Post · **How:** Assisted

The project's own `build.gradle` (the environment, not the modules) declares which core it runs and which Etendo Gradle plugins build it. For Etendo 27, change three values:

```groovy title="Before (Etendo 26)"
plugins {
    id 'com.etendoerp.gradleplugin' version '2.3.2'
    id 'com.etendoerp.testing.gradleplugin' version '2.1.0'
}

etendo {
    coreVersion = "[26.1.0,26.4.0)"
}
```

```groovy title="After (Etendo 27)"
plugins {
    id 'com.etendoerp.gradleplugin' version '27.1.0'
    id 'com.etendoerp.testing.gradleplugin' version '27.1.0'
}

etendo {
    coreVersion = "[27.1.0,27.2.0)"
}
```

- **The plugins only run on Gradle 9.** Change the Gradle wrapper in the same step ([M5](#m5-gradle-9-wrapper-and-custom-gradle-code)). The old plugins (2.x) fail on Gradle 9, and the 27.1.0 plugins are built for Gradle 9 (Groovy 4) and not supported on Gradle 8.
- **Core as a JAR or zip:** `coreVersion` decides which core is downloaded. Changing it is enough.
- **Core in sources:** the plugin takes the core version from `etendo.artifact.properties` in the project root, if the file exists, and uses `coreVersion` only when it does not. Set `artifact.version=27.1.0` in that file as well; otherwise module dependency checks (modules need core `[27.1.0,27.2.0)`, see [M2](#m2-version-bump-to-etendo-27-for-every-module)) still see the old core version.
- `settings.gradle` and `gradle.properties` need no change: the plugin repositories and keys are the same.

!!! note
    Pre-release builds of the plugins are published as `27.1.0-SNAPSHOT`.

---

### M2. Version bump to Etendo 27 for every module

**When it breaks:** Compile (dependency resolution) · **When:** Pre · **How:** Assisted

Every module released for Etendo 27 needs a new version that only accepts core 27.1.x, including modules without code changes (translations, reference data); otherwise they cannot be installed on Etendo 27.

```groovy title="Before (Etendo 26)"
version = "3.2.1"
implementation('com.etendoerp.platform:etendo-core:[26.1.0,26.4.0)')
```

```groovy title="After (Etendo 27)"
version = "4.0.0"
implementation('com.etendoerp.platform:etendo-core:[27.1.0,27.2.0)')
```

- Declare the core dependency exactly once.
- Keep `version` in `build.gradle` and in `src-db/database/sourcedata/AD_MODULE.xml` equal.
- Point dependencies on other modules to their Etendo 27 versions. Those versions must be published before a JAR-based environment can resolve them.

---

### M3. Precompiled module scripts and build validations must be recompiled

**When it breaks:** Runtime (`install` / `update.database`) · **When:** Post · **How:** Assisted

Module scripts (`src-util/modulescript`) and build validations (`src-util/buildvalidation`) run from their compiled classes in `build/classes`. If those `.class` files are committed to the repository or shipped inside the module package, `install` and `update.database` run them **as they are** and do not compile them again. Classes compiled for Etendo 26 still reference `javax.*`, usually `javax.servlet.ServletException`, which is in every Sqlc-generated `*Data` class.

Nothing fails at compile time, and the source may already be migrated. The build fails later, when the scripts run:

```text
src-db/database/build.xml:178: java.lang.NoClassDefFoundError: javax/servlet/ServletException
```

#### How to migrate

1. Find the compiled classes in your module that still reference `javax`:

    ```bash
    git ls-files '*.class' | while read f; do
      grep -qaE 'javax/(servlet|xml/bind|enterprise|inject)' "$f" && echo "$f"
    done
    ```

2. Recompile them from source on Etendo 27 with Java 17. Delete the old classes first: the Ant `javac` task skips classes that look newer than their sources.

    ```bash
    git ls-files -z 'src-util/*/build/classes/*.class' | xargs -0 rm -f
    ./gradlew compile.modulescript compile.buildvalidation -Dmodule=<your.module.javapackage>
    ```

    `compile.buildvalidation` fails with `srcdir ... does not exist` when the module has no build validations. That is expected.

3. Commit the regenerated classes.

!!! warning "Classes without source"
    A class whose source is gone cannot be recompiled. Do not delete it: it may still be needed. Convert it with a bytecode tool that maps `javax` to `jakarta`, such as the [Apache Tomcat migration tool for Jakarta EE](https://tomcat.apache.org/download-migration.cgi), and check that it still runs.

---

### M4. Merging newer code into a migrated branch

**When it breaks:** Compile · **When:** Post · **How:** Automatic (rerun the migration)

Code added on `main`/`develop` after a module was migrated still uses the old APIs (`javax.*`, `org.hibernate.criterion`, `org.apache.commons.lang`). Merging it raises **no conflict**; the problem only appears when compiling.

After every merge of newer code into a migrated branch, apply the changes in this guide again to the merged code and recompile, **including the tests** (`./gradlew compileTestJava`): the standard build (`smartbuild`) does not compile `src-test`.

---

### M5. Gradle 9 wrapper and custom Gradle code

**When it breaks:** Compile / Runtime (Gradle tasks) · **When:** Post · **How:** Assisted

Etendo 27 builds with **Gradle 9.9.4** (Etendo 26: Gradle 8.12.1). Gradle 9 itself needs **JDK 17 or later** to run.

1. Update the wrapper together with the plugins of [M1](#m1-project-buildgradle-core-version-and-etendo-gradle-plugins-2710): the old plugins fail on Gradle 9, and the new plugins are not supported on Gradle 8.

    ```properties title="gradle/wrapper/gradle-wrapper.properties"
    distributionUrl=https\://services.gradle.org/distributions/gradle-9.9.4-bin.zip
    ```

    Editing `distributionUrl` is enough: the existing wrapper downloads Gradle 9. To also refresh `gradlew`, `gradlew.bat` and the wrapper JAR, run `./gradlew wrapper --gradle-version 9.9.4` **before** changing the plugins, while the project still builds on Etendo 26.

2. Run Gradle with JDK 17 or later (`JAVA_HOME`). Etendo 27 itself needs Java 25: see [S4](#s4-java-25-for-gradle-and-tomcat).

    The plugin checks both before building an Etendo 27 core: it stops with `ERROR: Incompatible Gradle version` on a Gradle older than 9.1.0.

3. Check your **own** Gradle code: the project `build.gradle`, and any extra `*.gradle` scripts in the project or in your modules (for example `tasks.gradle`). The standard Etendo modules need no change for Gradle 9. Calls to removed APIs compile without errors, because Gradle scripts are Groovy, and fail only when the task runs (`MissingMethodException` / `Could not find method`):

    | Removed in Gradle 9 | Use instead |
    |---|---|
    | `exec { … }`, `project.exec { … }`, `javaexec { … }` | `ExecOperations` (inject it, or `project.objects.newInstance(…)` with an `@Inject` getter), or an `Exec` / `JavaExec` task |
    | `org.gradle.util.*` helpers (`VersionNumber`, `GUtil`, `ConfigureUtil`, …) | Your own code or a library |
    | Convention properties set at the top level, e.g. `sourceCompatibility = 17` | `java { sourceCompatibility = JavaVersion.VERSION_17 }` |
    | `configurations.someConfig.copyRecursive()` on a configuration that is not resolvable | A new resolvable configuration with the same dependencies |

    `buildDir` still works on Gradle 9 but is deprecated: use `layout.buildDirectory`. Run once with `./gradlew <task> --warning-mode all` to list the deprecations in your scripts. The full list is in Gradle's [upgrade guide from 8.x to 9.0](https://docs.gradle.org/9.9.4/userguide/upgrading_major_version_9.html).

---

## Server installation and configuration

### S1. New `Openbravo.properties` keys; `provider-config.xml` removed

**When it breaks:** Runtime (`generate.entities` during `update.database` / `compile.complete`) · **When:** Pre · **How:** Automatic

Etendo 27 adds two keys to `config/Openbravo.properties.template`. Existing installations do not get them, because `Openbravo.properties` is never regenerated. Add them by hand:

```properties
hibernate.type_contributors=org.openbravo.base.session.OBYesNoTypeContributor
hibernate.type.preferred_boolean_jdbc_type=CHAR
```

Etendo stores booleans as `Y`/`N` (`CHAR(1)`). Without these keys, Hibernate 6 sends HQL boolean literals as SQL booleans and entity generation fails with:

```text
operator does not exist: character = boolean
```

!!! warning "Misleading error"
    The build then stops with `srcdir src-gen does not exist`, because the original failure is hidden. If you see that message, check these two keys first.

Also delete `config/provider-config.xml` from existing installations; Etendo 27 no longer uses it.

---

### S2. Removed core modules (Google, OpenID) and their translations

**When it breaks:** Runtime (`update.database`) · **When:** Pre · **How:** Assisted

Etendo 27 removes two core modules that were already empty in Etendo 26 (Application Dictionary metadata and one table each, no Java code):

| Module | ID | Table |
| --- | --- | --- |
| `org.openbravo.service.integration.google` | `FF8080813129ADA401312CA1222A0005` | `OBSEIG_DEFAULTS` |
| `org.openbravo.service.integration.openid` | `FF8080813141B198013141B86DD70003` | `OBSOID_USER_IDENTIFIER` |

Their translation modules (`org.openbravo.service.integration.google.es_es`, `org.openbravo.service.integration.openid.es_es`) are removed too. If any module that depends on them is still installed, `update.database` fails:

```text
violates foreign key constraint "ad_module_dependency_ad_depend"
Key (ad_dependent_module_id)=(FF8080813129ADA401312CA1222A0005) is not present in table "ad_module"
```

Before upgrading:

1. Find the modules that depend on the removed ones:
    ```sql
    select m.javapackage
      from ad_module_dependency d
      join ad_module m on m.ad_module_id = d.ad_module_id
     where d.ad_dependent_module_id in ('FF8080813129ADA401312CA1222A0005',
                                        'FF8080813141B198013141B86DD70003');
    ```
2. Uninstall them (the two `.es_es` modules and any custom module in the list) and remove them from `modules/` and `build.gradle`.
3. Back up `OBSEIG_DEFAULTS` / `OBSOID_USER_IDENTIFIER` if they contain data (normally they are empty).
4. Run `update.database`.

---

### S3. Tomcat 11

**When it breaks:** Runtime · **When:** Post · **How:** Assisted

Etendo 27 is Jakarta EE (Servlet 6). It compiles on any Tomcat, but the webapp **does not deploy on Tomcat 9**, which is `javax.servlet`. It needs Tomcat 10.1 or later; the supported target is **Tomcat 11**.

- Tomcat 11 runs on Java 17 and later.
- Update `catalina.base` / `catalina.home` in `gradle.properties` and `Openbravo.properties` to the new Tomcat.
- Review `context.xml` and `server.xml` customizations: any class they reference must be a `jakarta` (Tomcat 10+) class.
- Docker: use a pinned Tomcat 11 image tag.

---

### S4. Java 25 for Gradle and Tomcat

**When it breaks:** Compile / Runtime · **When:** Post · **How:** Assisted

Etendo 27 runs on **Java 25** (Eclipse Temurin 25.0.5 or later; Etendo 26: Java 17). The build (Gradle) and the server (Tomcat) must both use it.

1. **Gradle.** Point `JAVA_HOME` to the JDK 25, or set it for this project only in `gradle.properties`:

    ```properties title="gradle.properties"
    org.gradle.java.home=/usr/lib/jvm/temurin-25-jdk-amd64
    ```

    Change the Gradle wrapper first ([M5](#m5-gradle-9-wrapper-and-custom-gradle-code)): Gradle 8 does not run on Java 25 and fails with `Unsupported class file major version 69`. Gradle 9.1 or later is needed.

2. **Tomcat.** Run Tomcat 11 ([S3](#s3-tomcat-11)) on the same JDK 25: `JAVA_HOME` (or `JRE_HOME`) in `bin/setenv.sh`, in the service definition (for example `Environment=JAVA_HOME=…` in a systemd unit), or a Tomcat image built on Temurin 25 (`tomcat:11.0.29-jdk25-temurin`).

3. **Use the same JDK for both.** The build compiles Etendo for the JDK that runs it: Java 25 class files (version 69), which do not load on a Tomcat that still runs Java 17 (`UnsupportedClassVersionError … class file version 69.0`).

- On Ubuntu servers managed with apt, the `openjdk-25-jdk` package also works (Ubuntu ships it with security updates, 22.04 included).
- Check with `java -version` (Gradle prints its JVM with `./gradlew --version`) and in Tomcat's `catalina.out` (`Java Home`, `JVM Version`).
- **The build checks it.** With an Etendo 27 core, `setup`, `install`, `update.database`, `export.database`, `smartbuild` and `compile.complete` stop with `ERROR: Incompatible Java version` when Gradle runs on a Java older than 25.0.5. With an earlier core, the plugin still asks only for Java 17. The check covers the Java that runs Gradle, not the one that runs Tomcat. To run only the check: `./gradlew checkJavaVersion`.

---

## Database: PostgreSQL 18

In upgrade order: before `pg_upgrade`, after `pg_upgrade`, after moving to a new operating system, after a `pg_dump` / `pg_restore` copy, and tuning.

### P1. PostgreSQL 18: data checksums are on by default, so `pg_upgrade` fails from a cluster without them

**When it breaks:** Runtime (`pg_upgrade` stops before it upgrades anything) · **When:** Pre (before `pg_upgrade` to PostgreSQL 18) · **How:** Assisted

!!! note "Only for `pg_upgrade`"
    Fresh installs and databases moved with `pg_dump` / `pg_restore` are not affected.

Since PostgreSQL 18, `initdb` turns data checksums on by default ([PostgreSQL 18 release notes](https://www.postgresql.org/docs/current/release-18.html)). Clusters created with older versions usually have them off, because that was the old default. `pg_upgrade` needs the same setting in the old and the new cluster, so the upgrade stops with:

```text
old cluster does not use data checksums but the new one does
```

#### How to fix

1. Check the old cluster:

    ```sql
    SHOW data_checksums;
    ```

2. If it shows `off`, choose one of these:

    - **Create the new PostgreSQL 18 cluster without checksums:** `initdb --no-data-checksums …`. With the Docker `postgres` image, set `POSTGRES_INITDB_ARGS=--no-data-checksums`. This is the quickest way, but the cluster then has no checksums.
    - **Turn checksums on in the old cluster first:** stop it and run `pg_checksums --enable -D <data directory>`, then run `pg_upgrade`. `pg_checksums` rewrites every data file, so on a large database it takes a long time and needs a maintenance window.

---

### P2. PostgreSQL 18: reindex full-text, `pg_trgm` and `ltree` indexes after `pg_upgrade`

**When it breaks:** Runtime (wrong or missing results from those indexes) · **When:** Post (after `pg_upgrade` to PostgreSQL 18) · **How:** Assisted

!!! note "Only for `pg_upgrade`"
    Fresh installs and databases moved with `pg_dump` / `pg_restore` are not affected: a restore builds every index again. Etendo core and the supported bundles create none of these indexes. This only concerns indexes you added yourself.

PostgreSQL 18 changed full-text search to use the cluster's default collation provider instead of always using libc. The [PostgreSQL 18 release notes](https://www.postgresql.org/docs/current/release-18.html) therefore recommend reindexing all full-text search and `pg_trgm` indexes after `pg_upgrade`. It matters when the cluster's default provider is not libc (ICU or builtin); reindexing is safe in any case. The [18.2 release notes](https://www.postgresql.org/docs/release/18.2/) also ask to reindex indexes on `ltree` columns.

#### How to fix

1. After `pg_upgrade`, list the affected indexes:

    ```sql
    select n.nspname as schema, c.relname as index, pg_get_indexdef(i.indexrelid) as definition
      from pg_index i
      join pg_class c on c.oid = i.indexrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname not in ('pg_catalog', 'information_schema')
       and pg_get_indexdef(i.indexrelid) ~* '(tsvector|trgm_ops|ltree)';
    ```

2. Rebuild each one (`CONCURRENTLY` avoids locking the table):

    ```sql
    REINDEX INDEX CONCURRENTLY <schema>.<index>;
    ```

---

### P3. New operating system: collation version mismatch on text indexes

**When it breaks:** Runtime (wrong query results, duplicate keys in unique indexes) · **When:** Post (database moved to a new OS without a restore) · **How:** Assisted

!!! note "Only when the data files move to another OS"
    This happens when an existing cluster is reused on a new operating system, for example Ubuntu 26.04: `pg_upgrade` on the new server, a copy of the data directory, or a physical replica. A `pg_dump` / `pg_restore` onto the new server is not affected.

PostgreSQL sorts text with the operating system's C library (glibc) by default. A new glibc version can sort some strings differently, so B-tree indexes on text columns built on the old system may be in the wrong order for the new one. PostgreSQL then warns when you connect:

```text
WARNING: database "<db>" has a collation version mismatch
DETAIL: The database was created using collation version 2.35, but the operating system provides version 2.39.
HINT: Rebuild all objects in this database that use the default collation and run ALTER DATABASE <db> REFRESH COLLATION VERSION, or build PostgreSQL with the right library version.
```

PostgreSQL keeps using those indexes even while it shows the warning.

#### How to fix

1. Check the database collation version:

    ```sql
    select datname, datcollversion, pg_database_collation_actual_version(oid) as actual_version
      from pg_database
     where datname = current_database();
    ```

2. If the two versions differ, rebuild the indexes **first**, then record the new version. Refreshing the version alone only hides the warning:

    ```sql
    REINDEX DATABASE <db>;
    ALTER DATABASE <db> REFRESH COLLATION VERSION;
    ```

    Run it in a maintenance window: `REINDEX DATABASE` locks each table while it rebuilds its indexes.

---

### P4. Database copied with `pg_dump` / `pg_restore` as a superuser

**When it breaks:** Runtime (`update.database`) · **When:** Post (after the restore) · **How:** Assisted

!!! warning "Only for copied databases"
    Fresh installs and databases that stay on their server are not affected. This only happens when an Etendo database is moved to another PostgreSQL server, for example a new PostgreSQL 18 one, with `pg_dump` and a `pg_restore` run as a superuser such as `postgres`.

Etendo defines `+` operators such as `date + numeric` with `COMMUTATOR = +`. PostgreSQL then also creates the reverse operators, `numeric + date` and `numeric + timestamptz`, as empty *shell* operators owned by the Etendo database user. `pg_dump` does not export shell operators: the restore recreates them owned by the user running it. The next `update.database` runs as the Etendo user, cannot recreate the `+` operators in `prescript-PostgreSql.sql`, and then fails on the views that use them:

```text
SQL Command failed with: ERROR: must be owner of operator +
...
SQL Command failed with: ERROR: operator does not exist: date + numeric
-- VIEW C_INVOICE_CANDIDATE_V
...
There were serious problems while updating the database.
```

#### How to fix

1. After the restore, list the shell operators and their owner:

    ```sql
    select oprname, oprleft::regtype, oprright::regtype, pg_get_userbyid(oprowner) as owner
      from pg_operator o
      join pg_namespace n on n.oid = o.oprnamespace
     where n.nspname = 'public' and o.oprcode = 0;
    ```

2. If the owner is not the Etendo database user (`bbdd.user`), give them to it, connected as a superuser:

    ```sql
    ALTER OPERATOR + (numeric, date)        OWNER TO <bbdd.user>;
    ALTER OPERATOR + (numeric, timestamptz) OWNER TO <bbdd.user>;
    ```

3. Run `update.database` (or `smartbuild`) again. The operators and the views are recreated.

---

### P5. PostgreSQL JIT compilation: turn it off for Etendo

**When it breaks:** Runtime (slower queries, no errors) · **When:** Pre (works on any PostgreSQL ≥ 11) · **How:** Assisted

PostgreSQL's `jit` setting is `on` by default, but JIT only runs when the server has the LLVM JIT library. Whether it does depends on how PostgreSQL was installed, so two PostgreSQL 18 servers can behave differently:

- PGDG Debian/Ubuntu packages up to PostgreSQL 17 include the library in the server package.
- From PostgreSQL 18 it is a separate package, `postgresql-18-jit`. It is a *Recommends* of `postgresql-18`, so a normal `apt install postgresql-18` installs it and JIT is active. Installs without recommended packages don't have it.
- Other distributions and hosted services package it their own way.

When JIT is available, PostgreSQL compiles every query whose planner cost is above `jit_above_cost` (100000). It also inlines and optimizes above `jit_inline_above_cost` / `jit_optimize_above_cost` (500000). Etendo's workload gains little from it:

- Etendo stores amounts and quantities as `NUMERIC`. JIT barely speeds up `NUMERIC` arithmetic.
- Large Etendo queries spend their time on I/O, joins and sorts, which JIT does not speed up.
- Compiling costs from tens to hundreds of milliseconds per query. When the planner overestimates a cost, short queries pay that price.

Measured on Etendo 27 / PostgreSQL 16 (`fact_acct` aggregations, no parallel workers): views and reports on normal data volumes never reached the threshold. With 1.3M rows, JIT made queries 2–5% slower. With 10M rows, a `group by` with aggregates was about 9% faster, and a `NUMERIC` filter didn't change.

#### How to fix

1. Check whether JIT is active (`pg_jit_available()` is `true` only when the library is installed):

    ```sql
    select current_setting('jit') as jit, pg_jit_available() as jit_available;
    ```

2. If both are `on` / `true`, turn JIT off for the Etendo database. The database owner can do this, and it takes effect for new connections, so restart Tomcat afterwards:

    ```sql
    ALTER DATABASE <db> SET jit = off;
    ```

    Or turn it off for the whole server (superuser): `ALTER SYSTEM SET jit = off;` and then `SELECT pg_reload_conf();`, or `jit = off` in `postgresql.conf`.

!!! tip "Measure before turning it back on"
    If a specific workload, such as analytics extracts on a large database, really benefits, enable JIT only for the role that runs it: `ALTER ROLE <role> SET jit = on;`. Compare the queries first with `EXPLAIN (ANALYZE)` and `set jit = on` / `off`. The `JIT` section of the plan shows the time spent compiling.

---

## Criteria API (`OBCriteria` / `Restrictions`)

### Q1. `org.hibernate.criterion.Restrictions` → `org.openbravo.dal.service.Restrictions`

**When it breaks:** Compile · **When:** Post · **How:** Automatic

The legacy Hibernate Criteria API (`org.hibernate.criterion.Restrictions`) was removed in Hibernate 6. Etendo provides a drop-in replacement at `org.openbravo.dal.service.Restrictions`, backed internally by the JPA Criteria API (`jakarta.persistence.criteria`).

#### How to migrate

Replace the import in every file that uses `Restrictions`:

```java title="Before (Hibernate 5.x)"
import org.hibernate.criterion.Restrictions;
```

```java title="After (Hibernate 6.x)"
import org.openbravo.dal.service.Restrictions;
```

No changes to call sites are required. All methods retain the same signatures:

| Method                                        | Description                               |
| --------------------------------------------- | ----------------------------------------- |
| `Restrictions.eq(property, value)`            | Equal                                     |
| `Restrictions.ne(property, value)`            | Not equal                                 |
| `Restrictions.gt(property, value)`            | Greater than                              |
| `Restrictions.ge(property, value)`            | Greater than or equal                     |
| `Restrictions.lt(property, value)`            | Less than                                 |
| `Restrictions.le(property, value)`            | Less than or equal                        |
| `Restrictions.like(property, value)`          | LIKE                                      |
| `Restrictions.ilike(property, value)`         | Case-insensitive LIKE                     |
| `Restrictions.in(property, values...)`        | IN (varargs or Collection)                |
| `Restrictions.isNull(property)`               | IS NULL                                   |
| `Restrictions.isNotNull(property)`            | IS NOT NULL                               |
| `Restrictions.between(property, low, high)`   | BETWEEN                                   |
| `Restrictions.eqProperty(prop1, prop2)`       | Equal (two properties)                    |
| `Restrictions.idEq(value)`                    | Equal on identifier                       |
| `Restrictions.allEq(Map)`                     | Equal on all map entries                  |
| `Restrictions.and(lhs, rhs)`                  | Logical AND                               |
| `Restrictions.or(lhs, rhs)`                   | Logical OR                                |
| `Restrictions.not(restriction)`               | Logical NOT                               |
| `Restrictions.conjunction()`                  | Empty AND group (buildable)               |
| `Restrictions.disjunction()`                  | Empty OR group (buildable)                |
| `Restrictions.eqOrIsNull(property, value)`    | Equal or IS NULL if value is null         |
| `Restrictions.neOrIsNotNull(property, value)` | Not equal or IS NOT NULL if value is null |

!!! warning "Return type is `Restriction`, not `Criterion`"
    The new class returns `org.openbravo.dal.service.Restriction` instances instead of `org.hibernate.criterion.Criterion`. Update any typed variable declarations:

    ```java title="Before"
    Criterion c = Restrictions.eq("active", true);
    ```

    ```java title="After"
    Restriction c = Restrictions.eq("active", true);
    ```

    If you pass the result directly to an `OBCriteria` method without storing it, no change is needed at the call site.

!!! danger "`NoClassDefFoundError: org/hibernate/criterion/Criterion` can also come from helper modules"
    After migrating your own imports, the same runtime error can still appear if a **shared helper class or dependency jar** was compiled against Hibernate 5 and still exposes or loads `Criterion` internally.

    Typical symptom:

    ```text
    java.lang.NoClassDefFoundError: org/hibernate/criterion/Criterion
    ```

    This usually means one of these is still true:

    - a utility class still imports `org.hibernate.criterion.*`
    - a method signature, field type, or local variable still uses `Criterion`
    - your module calls a helper from another module/jar that was not rebuilt for Hibernate 6/7

    Recommended fix:

    - search the whole codebase and all maintained modules for `org.hibernate.criterion`
    - replace `Criterion` with `org.openbravo.dal.service.Restriction`
    - replace `org.hibernate.criterion.Restrictions` with `org.openbravo.dal.service.Restrictions`
    - if a helper only needs simple metadata resolution, prefer moving that logic into the migrated module instead of depending on an old helper jar
    - rebuild/publish the dependent module so runtime classpaths no longer contain code compiled against the removed API

!!! warning "Inline fully-qualified calls"
    If your code uses the fully-qualified form `org.hibernate.criterion.Restrictions.eq(...)` inline (without an import), replace the qualifier too:

    ```java title="Before"
    .add(org.hibernate.criterion.Restrictions.eq("javaClassName", actionClassName))
    ```

    ```java title="After"
    .add(Restrictions.eq("javaClassName", actionClassName))
    ```

---

### Q2. `org.hibernate.criterion.Order` / `OBCriteria.addOrder()` → `OBCriteria.addOrderBy()`

**When it breaks:** Compile · **When:** Post · **How:** Automatic

The `org.hibernate.criterion.Order` class and the `OBCriteria.addOrder(Order)` method were removed. `OBCriteria` now exposes `addOrderBy(String property, boolean ascending)`.

#### How to migrate

Remove the `Order` import and replace each `addOrder` call:

```java title="Before"
import org.hibernate.criterion.Order;

criteria.addOrder(Order.asc(MyEntity.PROPERTY_NAME));
criteria.addOrder(Order.desc(MyEntity.PROPERTY_DATE));
```

```java title="After"
// no import needed

criteria.addOrderBy(MyEntity.PROPERTY_NAME, true);   // true = ascending
criteria.addOrderBy(MyEntity.PROPERTY_DATE, false);  // false = descending
```

!!! info "In Mockito tests"
    Tests that verified `addOrder` calls must be updated to verify `addOrderBy`:

    ```java title="Before"
    verify(criteria, atLeastOnce()).addOrder(any(Order.class));
    ```

    ```java title="After"
    verify(criteria, atLeastOnce()).addOrderBy(any(String.class), anyBoolean());
    ```

---

### Q3. `MatchMode` and `Restriction.ignoreCase()` removed: use `Restrictions.ilike()`

**When it breaks:** Compile · **When:** Post · **How:** Assisted

Both were part of the legacy Hibernate Criteria API. Case-insensitive matching now goes through `Restrictions.ilike()`.

#### `ignoreCase()`

The legacy `ignoreCase()` method on `Criterion` (now `Restriction`) no longer exists. For case-insensitive equality, use `Restrictions.ilike()` with the exact value.

!!! danger "Do not just delete `.ignoreCase()`"
    Removing the call makes the code compile again, but the query silently becomes **case-sensitive**: rows that matched before (for example a search key stored as `Success` looked up as `SUCCESS`) are no longer found, and nothing fails at build time. Review every removed `.ignoreCase()`: replace it as shown below when the lookup must stay case-insensitive. (The core made `OBMessageUtils.messageBD()` case-sensitive by default on purpose, see [R3](#r3-obmessageutilsmessagebd-is-case-sensitive-by-default).)

##### How to migrate

```java title="Before"
criteria.add(Restrictions.eq(MyEntity.PROPERTY_NAME, value).ignoreCase());
```

```java title="After"
criteria.add(Restrictions.ilike(MyEntity.PROPERTY_NAME, value));
```

`Restrictions.ilike()` performs a case-insensitive match (equivalent to PostgreSQL `ILIKE`). When you need an exact match regardless of case, pass the value without wildcards.

!!! warning "`ilike` is a LIKE"
    `_` and `%` in the value act as wildcards (`ilike(PROPERTY_SEARCHKEY, "RefInv_NegativeQty")` also matches `RefInvXNegativeQty`). Hibernate 5's `eq(...).ignoreCase()` was an exact comparison. If the value can contain `_` or `%` and an exact match matters, check the result in Java (`equalsIgnoreCase`) or filter on a lower-cased value.

#### `MatchMode`

`MatchMode` was part of the legacy Hibernate Criteria API and has no equivalent in the new stack. The `Restrictions.ilike()` replacement accepts a plain string pattern.

##### How to migrate

| Old usage                                             | Equivalent new usage                          |
| ----------------------------------------------------- | --------------------------------------------- |
| `Restrictions.ilike(prop, value, MatchMode.ANYWHERE)` | `Restrictions.ilike(prop, "%" + value + "%")` |
| `Restrictions.ilike(prop, value, MatchMode.START)`    | `Restrictions.ilike(prop, value + "%")`       |
| `Restrictions.ilike(prop, value, MatchMode.END)`      | `Restrictions.ilike(prop, "%" + value)`       |
| `Restrictions.ilike(prop, value, MatchMode.EXACT)`    | `Restrictions.ilike(prop, value)`             |

Remove the `import org.hibernate.criterion.MatchMode;` line.

---

### Q4. `Restrictions.sqlRestriction()` — native SQL predicates

**When it breaks:** Compile · **When:** Post · **How:** Automatic

The legacy `Restrictions.sqlRestriction(String sql)` method is available in the Etendo `org.openbravo.dal.service.Restrictions` class. Use `{alias}` as a placeholder for the entity's table alias (resolved at query time to `"e"` by default).

#### Usage

```java
criteria.add(Restrictions.sqlRestriction(
    "exists (select 1 from ad_user_roles ur where ur.ad_user_id = {alias}.ad_user_id)"));
```

!!! warning "Use sparingly"
    `sqlRestriction` embeds raw SQL and bypasses the JPA type system. Prefer typed `Restrictions` methods or JPA Criteria subqueries whenever possible.

---

### Q5. `OBCriteria.setFetchSize()` removed

**When it breaks:** Compile · **When:** Post · **How:** Assisted

`OBCriteria.setFetchSize(int)` no longer exists. On Etendo 26 `OBCriteria` inherited it from Hibernate's legacy Criteria API, which Hibernate 6 removed, and the new `OBCriteria` does not offer it.

!!! warning "An `OBCriteria` scroll reads the whole result"
    The fetch size is not only a performance hint. With PostgreSQL, a `ScrollMode.FORWARD_ONLY` scroll reads the rows in batches only when a fetch size is set. Without one, the driver loads the whole result into memory before the first `next()`, which can exhaust the heap on large tables. An `OBCriteria` query now always behaves that way. If you need batches, use `OBQuery`, which keeps `setFetchSize(int)`.

#### How to migrate

If the result is small, or the query does not scroll, remove the call:

```java title="Before"
OBCriteria<MyEntity> criteria = OBDal.getInstance().createCriteria(MyEntity.class);
criteria.setFetchSize(1000);
```

```java title="After"
OBCriteria<MyEntity> criteria = OBDal.getInstance().createCriteria(MyEntity.class);
// setFetchSize removed: the whole result is read at once
```

If the code scrolls over many rows, move it to `OBQuery` and keep the fetch size:

```java title="Before"
OBCriteria<StorageDetail> criteria = OBDal.getInstance().createCriteria(StorageDetail.class);
criteria.setFilterOnReadableOrganization(false);
criteria.setFetchSize(1000);
ScrollableResults scroll = criteria.scroll(ScrollMode.FORWARD_ONLY);
```

```java title="After"
OBQuery<StorageDetail> query = OBDal.getInstance().createQuery(StorageDetail.class, "");
query.setFilterOnReadableOrganization(false);
query.setFetchSize(1000);
ScrollableResults scroll = query.scroll(ScrollMode.FORWARD_ONLY);
```

Tests that mock the old code must then mock `createQuery(...)` instead of `createCriteria(...)`, including `setFetchSize(anyInt())`, which returns the `OBQuery`.

`OBQuery.setFetchSize(int)` and the Hibernate `Query.setFetchSize(int)` are unchanged: keep those calls.

---

### Q6. `OBCriteria.uniqueResult()` with a projection → `uniqueResult(Class)`

**When it breaks:** Compile and Runtime · **When:** Post · **How:** Automatic

`OBCriteria` is no longer built on Hibernate's legacy Criteria API, and `uniqueResult()` is now typed:

- `uniqueResult()` returns the entity type `E` of `OBCriteria<E>`. The usual cast `(Order) criteria.uniqueResult()` still compiles (it is simply redundant now), and `Order order = criteria.uniqueResult();` works without a cast.
- When a projection is set (`setProjection(...)`: count, max, sum, …), the result is not an entity, so it must be read with `uniqueResult(Class)`. Calling `uniqueResult()` with a projection set throws `OBException: Projection must not be set to use this method`.
- Without a projection, `uniqueResult(Class)` and `list(Class)` also accept the queried entity class (or a supertype of it) and return the same as `uniqueResult()` and `list()`, as a Hibernate typed query does. So `criteria.uniqueResult(Order.class)` and `(Order) criteria.uniqueResult()` are equivalent. Only a non-entity class without a projection (for example `uniqueResult(Long.class)` with no `setProjection`) throws `OBException: Projection must be set to use this method ...`.

#### How to migrate

```java title="Before (Hibernate 5.x)"
criteria.setProjection(Projections.max(OrderLine.PROPERTY_LINENO));
Long maxLineNo = (Long) criteria.uniqueResult();
```

```java title="After (Hibernate 6.x)"
criteria.setProjection(Projections.max(OrderLine.PROPERTY_LINENO));
Long maxLineNo = criteria.uniqueResult(Long.class);
```

!!! danger "Compiles, but fails at runtime"
    Code that stores the result in an `Object` variable (`Object o = criteria.uniqueResult();`) still compiles but throws at runtime. Search for every `setProjection` call and check how the result is read.

!!! info "In Mockito tests"
    Stub the same overload the code under test calls, with the same class:

    ```java title="Before"
    when(criteria.uniqueResult()).thenReturn(5L);
    ```

    ```java title="After"
    when(criteria.uniqueResult(Long.class)).thenReturn(5L);
    ```

    A stub of `uniqueResult()` that returns a number, a date or any non-entity value no longer compiles.

---

## HQL, native queries and Hibernate APIs

### H1. `Session.createSQLQuery()` → `Session.createNativeQuery()`

**When it breaks:** Compile · **When:** Post · **How:** Automatic

`Session.createSQLQuery(String sql)` was removed in Hibernate 6. The replacement is `createNativeQuery(String sql, Class<T> resultType)`, which requires an explicit result type.

#### How to migrate

```java title="Before (Hibernate 5.x)"
String result = (String) session.createSQLQuery("select get_uuid()")
    .setMaxResults(1)
    .uniqueResult();
```

```java title="After (Hibernate 6.x)"
String result = session.createNativeQuery("select get_uuid()", String.class)
    .setMaxResults(1)
    .uniqueResult();
```

!!! info "Via OBDal"
    When calling through `OBDal.getInstance().getSession()`, the same replacement applies:

    ```java title="Before"
    OBDal.getInstance().getSession().createSQLQuery(sql).setMaxResults(1).uniqueResult();
    ```

    ```java title="After"
    OBDal.getInstance().getSession().createNativeQuery(sql, MyResultType.class).setMaxResults(1).uniqueResult();
    ```

!!! info "DML native queries"
    For `UPDATE`, `DELETE`, or other native statements executed only with `executeUpdate()`, use the overload without a result class:

    ```java title="Before"
    Query update = OBDal.getInstance().getSession().createSQLQuery(sql);
    ```

    ```java title="After"
    Query update = OBDal.getInstance().getSession().createNativeQuery(sql);
    ```

!!! info "Mockito tests"
    Tests must stub the same overload used by production code. For scalar selects, include the result type matcher:

    ```java title="Before"
    when(session.createSQLQuery(anyString())).thenReturn(mockQuery);
    ```

    ```java title="After"
    when(session.createNativeQuery(anyString(), eq(String.class))).thenReturn(mockQuery);
    ```

For DML statements, stub/verify `createNativeQuery(anyString())` instead.

---

### H2. `ScrollableResults.get()` return type changed

**When it breaks:** Compile · **When:** Post · **How:** Assisted

In Hibernate 5, `ScrollableResults.get()` returned `Object[]` (an array), so the first column was accessed as `get()[0]`. In Hibernate 6, `ScrollableResults<R>` is generic and `get()` returns `R` directly.

#### How to migrate

```java title="Before (Hibernate 5.x)"
OBCriteria<MyEntity> criteria = OBDal.getInstance().createCriteria(MyEntity.class);
try (ScrollableResults scroller = criteria.scroll()) {
    while (scroller.next()) {
        MyEntity entity = (MyEntity) scroller.get()[0];
    }
}
```

```java title="After (Hibernate 6.x)"
OBCriteria<MyEntity> criteria = OBDal.getInstance().createCriteria(MyEntity.class);
try (ScrollableResults<MyEntity> scroller = criteria.scroll()) {
    while (scroller.next()) {
        MyEntity entity = scroller.get();
    }
}
```

Remove the `[0]` array access. The cast is also unnecessary when the generic type is specified.

#### In Mockito tests

**When it breaks:** Runtime (tests) · **When:** Post · **How:** Automatic

Unit tests that mock `ScrollableResults.get()` must return the entity itself, not `new Object[] { entity }`. The test still compiles, because a raw `ScrollableResults` mock accepts any `Object`, but the migrated code casts the value to the entity and fails:

```text
ClassCastException: class [Ljava.lang.Object; cannot be cast to class org.openbravo.model.common.order.OrderLine
```

```java title="Before (Hibernate 5.x)"
when(scroller.next()).thenReturn(true, false);
when(scroller.get()).thenReturn(new Object[] { orderLine });
```

```java title="After (Hibernate 6.x)"
when(scroller.next()).thenReturn(true, false);
when(scroller.get()).thenReturn(orderLine);
```

The same applies to `doReturn(new Object[] { entity }).when(scroller).get()`: use `doReturn(entity)`.

---

### H3. Database functions used in HQL must be registered with a return type

**When it breaks:** Runtime · **When:** Post · **How:** Assisted

Hibernate 5 passed any unknown function in HQL straight to the database. Hibernate 6 still accepts an unregistered function, but types its result as `Object`, and **type-checks the arguments of registered functions**. An unregistered function wrapped in a typed one fails when the query is built:

```text
FunctionArgumentException: Parameter 1 of function 'to_number()' has type 'STRING',
but argument is of type 'java.lang.Object'
```

The same applies when the result is compared, summed or read with a typed `createQuery(hql, BigDecimal.class)`.

#### How to migrate

Register every database function your HQL uses, with its real return type, in your module's `SQLFunctionRegister`. Its method now returns `SqmFunctionDescriptor` instead of `SQLFunction`, and Hibernate 6 keeps `StandardSQLFunction`, so the definitions stay the same:

```java title="Before (Hibernate 5.x)"
import org.hibernate.dialect.function.SQLFunction;
import org.hibernate.dialect.function.StandardSQLFunction;
import org.hibernate.type.StandardBasicTypes;

@ApplicationScoped
public class MySQLFunctionRegister implements SQLFunctionRegister {
  @Override
  public Map<String, SQLFunction> getSQLFunctions() {
    Map<String, SQLFunction> functions = new HashMap<>();
    functions.put("my_amount", new StandardSQLFunction("my_amount", StandardBasicTypes.BIG_DECIMAL));
    return functions;
  }
}
```

```java title="After (Hibernate 6.x)"
import org.hibernate.dialect.function.StandardSQLFunction;
import org.hibernate.query.sqm.function.SqmFunctionDescriptor;
import org.hibernate.type.StandardBasicTypes;

@ApplicationScoped
public class MySQLFunctionRegister implements SQLFunctionRegister {
  @Override
  public Map<String, SqmFunctionDescriptor> getSQLFunctions() {
    Map<String, SqmFunctionDescriptor> functions = new HashMap<>();
    functions.put("my_amount", new StandardSQLFunction("my_amount", StandardBasicTypes.BIG_DECIMAL));
    return functions;
  }
}
```

Use the database function's return type (`NUMERIC` → `BIG_DECIMAL`, `VARCHAR` → `STRING`, `TIMESTAMP` → `TIMESTAMP`, …). Functions that did not need a register in Etendo 26 because they were only used untyped may need one now.

!!! info "Already registered by the core"
    The core registers its own database functions, including `c_divide(numeric, numeric)` and `to_number` with the overloads the Etendo database defines (`text`, `integer`, `bigint`, `numeric`, `interval`, and `text, format`), so `to_number(c_divide(a, b))` or `to_number(<numeric expression>)` work without any change.

---

### H4. HQL: an association compared with an ID string

**When it breaks:** Runtime · **When:** Pre · **How:** Assisted

Hibernate 6 types HQL strictly: an association (a property that points to another entity) can only be compared with an entity of that type. Hibernate 5 accepted comparing it with the ID as a string. Hibernate 6 fails when the query is created:

```text
SemanticException: Cannot compare left expression of type 'FIN_Payment' with right expression of type 'java.lang.String'
```

#### How to migrate

Compare the association's `id` with a bound parameter, or pass the entity itself. Both forms already work on Hibernate 5, so the change can be made before the upgrade:

```java title="Before"
hql.append(" where payment = '").append(payment.getId()).append("'");
final Query query = session.createQuery(hql.toString());
```

```java title="After"
hql.append(" where payment.id = :paymentId");
final Query<Integer> query = session.createQuery(hql.toString(), Integer.class);
query.setParameter("paymentId", payment.getId());
```

```java title="After (alternative: pass the entity)"
hql.append(" where payment = :payment");
query.setParameter("payment", payment);
```

The same applies to a parameter that holds an ID: `where e.businessPartner = :bpId` becomes `where e.businessPartner.id = :bpId`. A bound parameter is preferred over `payment.id = '...'` with the value concatenated: the query text stays the same for every value and the value cannot change the query.

Look for HQL that compares a property with a quoted value or an ID parameter, in Java (`" = '" + x.getId()`, `= :...Id`) and in HQL stored in the Application Dictionary (where clauses of tabs, selectors and HQL-based data sources).

#### Dates compared with text

The same check applies to dates. Hibernate 5 accepted a date property compared with a quoted value. Hibernate 6 rejects it:

```text
SemanticException: Cannot compare left expression of type 'java.sql.Timestamp' with right expression of type 'java.lang.String'
```

Use a bound date parameter. When the condition can only be text, such as a filter that a transformer adds to an HQL table, convert the value with `to_timestamp` and its format:

```java title="Before"
" and COALESCE(ips.expectedDate, ops.expectedDate) >= '" + value + "'"
```

```java title="After"
" and COALESCE(ips.expectedDate, ops.expectedDate) >= to_timestamp('" + value + "', 'YYYY-MM-DD')"
```

---

### H5. `Property.setValueGenerationStrategy()` → `Property.setValueGeneratorCreator()`

**When it breaks:** Compile · **When:** Post · **How:** Assisted

`org.hibernate.mapping.Property.setValueGenerationStrategy(AnnotationValueGeneration)` was removed in Hibernate 6. The replacement is `setValueGeneratorCreator(GeneratorCreator)`.

`AnnotationValueGeneration` extends `Generator` in Hibernate 6, so an existing `DefaultSequenceGenerator` instance can be passed using a lambda that ignores the context argument.

#### How to migrate

```java title="Before (Hibernate 5.x)"
import org.hibernate.mapping.Property;

entity.getProperty(propertyName).setValueGenerationStrategy(generator);
```

```java title="After (Hibernate 6.x)"
// no new import needed — GeneratorCreator is a functional interface

final DefaultSequenceGenerator finalGenerator = generator;
entity.getProperty(propertyName).setValueGeneratorCreator(context -> finalGenerator);
```

The variable captured by the lambda must be effectively final. If `generator` is reassigned in a loop, introduce a `final` local copy (`finalGenerator`) before the lambda.

This change typically appears in auto-generated `*SequenceContributor` classes under `src-gen/`. The fix must also be applied to the FreeMarker template at `src/org/openbravo/base/gen/entitySequenceContributor.ftl` so that newly generated files use the correct API.

---

### H6. HQL: `group by` repeats an expression that uses the ID of a joined entity

**When it breaks:** Runtime · **When:** Post · **How:** Assisted

A query that has the same expression in `select` and `group by`, such as `coalesce(pt.id, t.id)`, worked on Hibernate 5. On Hibernate 6 it can fail when the expression uses the `id` of a joined entity. Hibernate 6 can take that ID from the foreign key column in `select` and from the joined table in `group by`. The two expressions are then different in SQL, and PostgreSQL rejects the query:

```text
ERROR: column "t1_0.parent_tax_id" must appear in the GROUP BY clause or be used in an aggregate function
```

It fails even when the query would return no rows. It is not limited to `coalesce`: `upper(t.id)` or a `case` over `t.id` fail in the same way. These cases are not affected:

- Plain IDs (`select t.id ... group by t.id`).
- Expressions over other properties, such as `coalesce(pt.name, t.name)`.
- Queries that also group by the ID of the entity that holds the reference.

#### How to migrate

**Queries created in Java:** give the expression an alias in `select` and group by the alias. If the query also orders by the expression, use the alias there too:

```java title="Before"
"select coalesce(pt.id, t.id) as taxId, sum(it.taxAmount)"
    + " from InvoiceTax it join it.tax t left join t.parentTaxRate pt"
    + " group by coalesce(pt.id, t.id)"
    + " order by coalesce(pt.id, t.id)"
```

```java title="After"
"select coalesce(pt.id, t.id) as taxId, sum(it.taxAmount)"
    + " from InvoiceTax it join it.tax t left join t.parentTaxRate pt"
    + " group by taxId"
    + " order by taxId"
```

**HQL tables (`AD_TABLE.HQLQUERY`) and their `HqlQueryTransformer` classes:** do not group by an alias. To count the rows, the data source replaces the whole `select` with `count(*)`, so the alias no longer exists and the query fails with `Could not interpret path expression`. Keep the expression in `group by` and wrap the one in `select` with `max()`. All the rows of a group have the same value, so the result does not change:

```java title="Before"
selectClause.append(" COALESCE(ips.finPaymentmethod.id, ops.finPaymentmethod.id) as paymentMethod, ");
groupByClause.append(" COALESCE(ips.finPaymentmethod.id, ops.finPaymentmethod.id), ");
```

```java title="After"
selectClause.append(" max(COALESCE(ips.finPaymentmethod.id, ops.finPaymentmethod.id)) as paymentMethod, ");
groupByClause.append(" COALESCE(ips.finPaymentmethod.id, ops.finPaymentmethod.id), ");
```

Look for `group by` clauses that contain a function or a `case` with an `.id` inside, in Java and in HQL stored in the Application Dictionary. The build does not detect them: run each query once.

---

### H7. HQL: `coalesce` over entities

**When it breaks:** Runtime · **When:** Pre · **How:** Assisted

Hibernate 5 accepted joined entities as arguments of `coalesce`, for example to check that at least one of two left joins found a row. Hibernate 6 rejects the query:

```text
org.hibernate.query.sqm.produce.function.FunctionArgumentException: ... was not typed as an allowable function return type
```

#### How to migrate

Use the `id` of each entity:

```java title="Before"
" where psd.paymentDetails is null and coalesce(ips, ops) is not null"
```

```java title="After"
" where psd.paymentDetails is null and coalesce(ips.id, ops.id) is not null"
```

Look for `coalesce(` with arguments that are only an alias or an association, in Java and in HQL stored in the Application Dictionary. If the same expression is also in `group by`, see H6.

---

## Runtime behavior changes

These compile without errors but behave differently at runtime.

### R1. `OBDal.refresh()` now loads the child lists of the refreshed object

**When it breaks:** Runtime (behavior change) · **When:** Post · **How:** Assisted

!!! warning "Behavior change"
    `OBDal.refresh()` itself did not change: it still calls Hibernate's `Session.refresh()`. What changed is Hibernate. Child lists (for example `Order.getOrderLineList()`) are mapped with `cascade="all,delete-orphan"`, so a refresh cascades to them. Hibernate 5 reloaded at most one of those lists during the refresh and left the rest unloaded until first use. **Hibernate 6 reloads every child list immediately.** After a refresh you read the same data as before; what differs is that the lists are now in memory.

A refresh of a header with many lines also costs more now, because all its lines are loaded.

There are two visible effects, both on deletes.

#### Deleting a child that is still in a loaded list

Code that refreshes a parent and then deletes one of its children with `OBDal.remove(child)`, while the child is still in the parent's list, fails when the session is flushed: Hibernate finds the deleted child in a loaded list with cascade.

```text
deleted object would be re-saved by cascade (remove deleted object from associations)
```

In Etendo 26 the same code usually worked only because the list was not loaded. It already failed in Etendo 26 whenever the list had been read before the delete.

**How to migrate:** take the child out of its parent's list before removing it. This is the pattern Hibernate documents, and it works on both versions:

```java title="Before"
OBDal.getInstance().refresh(order);
OBDal.getInstance().remove(line);
OBDal.getInstance().flush();       // fails on Hibernate 6
```

```java title="After"
OBDal.getInstance().refresh(order);
order.getOrderLineList().remove(line);
OBDal.getInstance().remove(line);
OBDal.getInstance().flush();
```

#### Deleting a parent leaves the children created after the refresh

A child saved with only `child.setParent(parent)` is not added to the parent's list in memory. When the parent was refreshed before the child existed, its list was loaded without the child and stays that way. `OBDal.remove(parent)` cascades over the list in memory, so the child is not deleted, and the flush fails on the database foreign key:

```text
ERROR: update or delete on table "m_rappel" violates foreign key constraint "m_rappel_m_rappel_scale" on table "m_rappel_scale"
```

In Etendo 26 the refresh left these lists unloaded, so the delete cascade read them from the database and found the child. Children created by database code (for example the taxes and payment plan that `C_Invoice_Post` creates) are never in the list in memory either.

**How to migrate:** refresh the parent right before removing it, so the cascade sees the children that exist in the database. This works on both versions and also covers children created by database code:

```java title="Before"
VolumeDiscount rappel = createRappel();        // save, flush, refresh(rappel)
DiscountScale scale = createScale(rappel);     // scale.setVolumeDiscount(rappel), save, flush
...
OBDal.getInstance().remove(rappel);
OBDal.getInstance().flush();                   // fails on Hibernate 6: the scale is still there
```

```java title="After"
OBDal.getInstance().refresh(rappel);           // reloads the scale list from the database
OBDal.getInstance().remove(rappel);
OBDal.getInstance().flush();
```

Adding the child to the parent's list when you create it (`rappel.getPricingVolumeDiscountScaleList().add(scale)`) also works, but only for children created in Java.

#### Finding the affected code

Search your module (including `src-test`, where test cleanups often refresh and delete) for `OBDal.getInstance().remove(`:

- on an object that belongs to a parent's child list: check whether the parent was refreshed or its list was read in the same session (first case);
- on a parent: check whether it was refreshed before some of its children were created in the same session (second case).

There is no option to refresh only the object without its lists: Hibernate 6 runs the cascade and the reload inside `Session.refresh()`.

---

### R2. JDBC errors are no longer wrapped in an extra `PersistenceException`

**When it breaks:** Runtime (behavior change) · **When:** Pre · **How:** Assisted

!!! warning "Behavior change"
    Hibernate 5 converted a database error raised by a query or a flush (`Query.list()`, `uniqueResult()`, `executeUpdate()`, `OBDal.flush()`, commit) into a **new** `PersistenceException` that wraps the Hibernate exception. Since Hibernate 6.2 the Hibernate exception (`GenericJDBCException`, `ConstraintViolationException`, ...) is thrown **as it is**: it already extends `PersistenceException`, so there is no extra wrapper ([HHH-15797](https://hibernate.atlassian.net/browse/HHH-15797), fixed in 6.2.0: "don't wrap `HibernateException` in `PersistenceException` b/c it is one already. Note that change 3 potentially breaks user programs").

The exception chain is one level shorter:

| | Thrown | `getCause()` | `getCause().getCause()` |
|---|---|---|---|
| Hibernate 5 | `PersistenceException` | `GenericJDBCException` | `PSQLException` |
| Hibernate 6 | `GenericJDBCException` | `PSQLException` | `null` |

`catch (PersistenceException e)` still catches it. What breaks is code that walks a fixed number of causes to reach the database message, for example to show the text raised by a PL/SQL function:

```java
} catch (PersistenceException e) {
  String message = e.getCause().getCause().getMessage();   // NullPointerException on Hibernate 6
```

The `NullPointerException` is thrown inside the `catch` block, so the error handling that follows it (rollback, message to the user) does not run.

The same issue also changed the message of the Hibernate exception itself: it now ends with the SQL statement (`could not execute statement [ERROR: ...] [delete from M_Rappel where M_Rappel_ID=?]`). Code that parses `e.getMessage()` of the Hibernate exception gets that extra text. The message of the database exception (`PSQLException`) did not change.

#### How to migrate

Take the database message from the root cause instead of a fixed depth. `ExceptionUtils.getRootCause()` (Apache Commons Lang 3, shipped with Etendo) returns the deepest cause on both versions, so the change can be made before the upgrade:

```java title="Before"
} catch (PersistenceException e) {
  String message = e.getCause().getCause().getMessage();
```

```java title="After"
import org.apache.commons.lang3.exception.ExceptionUtils;
...
} catch (PersistenceException e) {
  String message = ExceptionUtils.getRootCause(e).getMessage();
```

Search your module for `getCause().getCause()` (and deeper chains) in code that handles exceptions from queries, `OBDal.flush()` or commits, and for code that parses `getMessage()` of a `PersistenceException` or `JDBCException`.

---

_More migration changes will be added to this guide as the migration progresses._

---

This work is licensed under :material-creative-commons: :fontawesome-brands-creative-commons-by: :fontawesome-brands-creative-commons-sa: [ CC BY-SA 2.5 ES](https://creativecommons.org/licenses/by-sa/2.5/es/){target="_blank"} by [Futit Services S.L](https://etendo.software){target="_blank"}.

---

### R3. `OBMessageUtils.messageBD()` is case-sensitive by default

**When it breaks:** Runtime (behavior change) · **When:** Post · **How:** Assisted

In Etendo 26, `OBMessageUtils.messageBD(String)` and `messageBD(String, boolean escape)` found the `AD_Message` search key and, when no message existed, the `AD_Element` column name, **ignoring case**. From Etendo 27 they match **case-sensitively**: the code must be written exactly as it is stored. To ignore case, call the three-argument overload with `ignoreCase = true`.

```java title="Etendo 26"
OBMessageUtils.messageBD("success");               // found AD_Message "Success"
```

```java title="Etendo 27"
OBMessageUtils.messageBD("success");               // not found: returns the code itself, "success"
OBMessageUtils.messageBD("Success");               // found
OBMessageUtils.messageBD("success", true, true);   // found: ignoreCase = true
```

Nothing fails: a key with the wrong case simply returns the key instead of the translated text, so the user sees the raw code in a message or a label.

- `messageBD(String strCode, boolean ignoreCase, boolean escape)` with `ignoreCase = true` compares ignoring case but still exactly: `_` and `%` in the code are not wildcards.
- `Utility.messageBD(ConnectionProvider, ...)` / `BasicUtility.messageBD(...)` (SQLC based) do not change: they were already case-sensitive in Etendo 26.

#### How to migrate

Search your module for `messageBD(` (Java) and for `@...@` message codes passed to `OBMessageUtils`/`Utility.translateError`/`parseTranslation`, and check that each code matches the `Search Key` of its `AD_Message` (or the `DB Column Name` of its `AD_Element`) exactly, including case. Fix the code in Java, not the search key in the dictionary (other modules may use it). Where the case of the code is not under your control (for example it comes from user input or an external system), use `messageBD(code, true, escape)`.

---

## Java 25 APIs

### A1. `new URL(String)` is deprecated and checks the host when the URL is created

**When it breaks:** Runtime (behavior change); deprecation warning at compile time · **When:** Pre · **How:** Assisted

Since Java 20 the `java.net.URL` constructors are deprecated, and `new URL(...)` checks the host as soon as the URL is created. A host with an illegal character, such as a space, now throws `MalformedURLException` from the constructor. On Java 17 the constructor accepted it and the error only appeared at `openConnection()` / `connect()`.

Code that builds the URL **before** its `try` block, and handles connection errors only inside it, lets the exception escape:

```java title="Etendo 26"
URL url = new URL("http://" + host + ":" + port + path);   // Java 25: MalformedURLException here
try {
  HttpURLConnection connection = (HttpURLConnection) url.openConnection();
  // ...
} catch (Exception e) {
  throw new OBException(OBMessageUtils.messageBD("MyModule_ConnError"));   // no longer reached
}
```

```java title="Etendo 27"
try {
  URL url = URI.create("http://" + host + ":" + port + path).toURL();
  HttpURLConnection connection = (HttpURLConnection) url.openConnection();
  // ...
} catch (Exception e) {
  throw new OBException(OBMessageUtils.messageBD("MyModule_ConnError"));
}
```

Nothing fails at compile time. A host taken from configuration (`Openbravo.properties`, a preference, a table) with an invalid value now shows the user a raw `MalformedURLException` instead of the module's own error message. Tests that expect the module's exception for an invalid host fail.

- `URI.create(s)` is stricter than `new URL(s)`. It throws `IllegalArgumentException` (unchecked) for characters that `new URL` accepted, such as a space or `|` in the path or query. `toURL()` throws `IllegalArgumentException` for a relative URI.
- When the path or query is built from values that may contain such characters, use the multi-argument constructor, which encodes them: `new URI("http", null, host, port, path, query, null).toURL()` gives `http://h:80/a%20b?q=x%20y` for path `/a b` and query `q=x y`.
- Host names with `_` (for example Docker service names) still work.
- The JVM option `-Djdk.net.url.delayParsing=true` restores the Java 17 behavior. It is a temporary compatibility switch: fix the code instead.

#### How to migrate

Search your module for `new URL(` in `src` and `src-test`. For each call:

1. Replace it with `URI.create(...).toURL()`, or with the multi-argument `URI` constructor when parts of the URL come from user data.
2. Move it inside the `try` block that handles the connection errors, or catch `MalformedURLException` / `IllegalArgumentException` where it is.

This can be applied on Etendo 26: `URI.create(...).toURL()` behaves the same on Java 17.

---

## Reports (JasperReports 7)

### D1. `.jrxml` files must be converted to the JasperReports 7 format

**When it breaks:** Runtime (the report doesn't open or print) · **When:** Post · **How:** Automatic (`jasper.migrate`), then print the report to check it

Etendo 27 uses **JasperReports 7.1.1** (Etendo 26: 6.17). Jasper 7 can't read the `.jrxml` format of earlier versions: the report fails with `JRException: Unable to load report`. Nothing fails when the module is built.

A report is in the old format when its `<jasperReport>` tag contains `http://jasperreports.sourceforge.net/jasperreports`:

```bash
grep -rl --include=*.jrxml "sourceforge.net/jasperreports" modules/
```

#### How to migrate

The Etendo Gradle plugin 27.1.0 ([M1](#m1-project-buildgradle-core-version-and-etendo-gradle-plugins-2710)) brings the task `jasper.migrate`. Don't rewrite the files by hand.

1. Commit your modules, so that you can review the changes with `git diff`.
2. Check the reports. `--check` changes nothing. Don't use `--dry-run`: it belongs to Gradle and skips the task without checking anything.

    ```bash
    ./gradlew jasper.migrate --check                                # all the modules in modules/
    ./gradlew jasper.migrate --check -Ppkg=com.my.module            # one module
    ./gradlew jasper.migrate --check -Ppkg=com.my.module,com.other  # several modules
    ```

3. Migrate them. The task validates **all** the reports first. If one is invalid, it stops and changes no file:

    ```bash
    ./gradlew jasper.migrate                   # accepts -Ppkg too
    ./gradlew jasper.migrate --skip-invalid    # migrate the valid ones and leave the others as they are
    ```

4. Print each migrated report. The task checks the design of the report, not its Java expressions or its data.

What the task lists:

| Line | Meaning |
|---|---|
| `VALID` / `MIGRATED` | The report can be migrated / was migrated |
| `INVALID` | The report can't be migrated, with the reason. Fix it, or convert it with Jaspersoft Studio 7 (open it and save it) |
| `RECOMPILE` | A compiled `.jasper` file that Jasper 7 can't load ([D2](#d2-compiled-reports-jasper-must-be-compiled-again)) |

- The official Jasper 6 library reads each report and the official Jasper 7 library writes it. A report is valid when Jasper 6 can read it, everything in it has an equivalent in Jasper 7, Jasper 7 reads the result again without differences and finds no new design errors, and the file can be written.
- Reports already in the new format are not changed, so the task can run again at any time.
- The folders `build` and `WebContent` are skipped.
- XML comments and the original indentation are not kept. `.jrtx` style templates are not migrated.
- The first run downloads both Jasper versions from the repositories of the project. They are not added to the project.

What changes in the file:

| Etendo 26 | Etendo 27 |
|---|---|
| `<jasperReport xmlns="…" xmlns:xsi="…" xsi:schemaLocation="…" …>` | `<jasperReport …>` without namespaces |
| `<staticText>`, `<textField>`, `<image>`, `<line>`, `<rectangle>`, `<frame>`, `<subreport>`, … | `<element kind="staticText">`, `<element kind="textField">`, … |
| `<reportElement x="" y="" width="" height="" style="">` inside the element | Attributes of `<element>` |
| `<textElement textAlignment="Right" verticalAlignment="Middle"><font size="8" isBold="true"/>` | `hTextAlign="Right" vTextAlign="Middle" fontSize="8.0" bold="true"` on `<element>` |
| `<textFieldExpression>`, `<variableExpression>`, `<groupExpression>`, `<subreportExpression>`, … | `<expression>` |
| `<queryString>` | `<query language="sql">` |
| `<import value="java.util.*"/>` | `<import>java.util.*</import>` |
| `<title><band height="50">` (also `pageHeader`, `columnHeader`, `pageFooter`, `summary`, …) | `<title height="50">`. `detail`, `groupHeader` and `groupFooter` keep `<band>` |
| `isStretchWithOverflow="true"` | `textAdjust="StretchHeight"` |
| `isBlankWhenNull`, `isForPrompting`, `isDefault`, … | The same name without `is`: `blankWhenNull`, `forPrompting`, `default` |
| `stretchType="RelativeToBandHeight"` | `stretchType="ContainerHeight"` |
| `stretchType="RelativeToTallestObject"` | `stretchType="ElementGroupHeight"` |
| `isSplitAllowed` | `splitType` |
| `vAlign` in a style | `vTextAlign` and `vImageAlign` |
| `<componentElement>` with `<jr:Code39>` | `<element kind="component"><component kind="barcode4j:Code39">` |
| `<pieChart>`, `<barChart>`, … | `<element kind="chart" chartType="…">` |

Reports written inside Java code (a `.jrxml` in a `String`) need the same change.

---

### D2. Compiled reports (`.jasper`) must be compiled again

**When it breaks:** Runtime · **When:** Post · **How:** Assisted

A `.jasper` file compiled with an earlier version can't be loaded: `InvalidClassException: net.sf.jasperreports.engine.base.JRBaseReport; incompatible types for field columnCount`. This also happens when only a **subreport** is compiled, for example `<expression><![CDATA[$P{SUBREPORT_DIR} + "MyReport_lines.jasper"]]></expression>`: the main report opens and the subreport fails.

#### How to migrate

1. Find the files: `find modules -name '*.jasper'`. `./gradlew jasper.migrate --check` lists the ones that Jasper 7 can't load (`RECOMPILE`).
2. Convert the `.jrxml` ([D1](#d1-jrxml-files-must-be-converted-to-the-jasperreports-7-format)) and compile it again with JasperReports 7.1.1.
3. Delete the `.jasper` files that no report or Java class uses. Etendo compiles `.jrxml` files when they are printed.

---

### D3. Borders without a width lose the width of the style

**When it breaks:** Runtime (behavior change) · **When:** Pre · **How:** Automatic (`jasper.migrate`)

When an element sets the color of a border but not its width, Jasper 6 took the width from the style of the element. Jasper 7 doesn't, and the border isn't printed. No error is shown.

```xml title="Etendo 26"
<style name="Header"><box><leftPen lineWidth="1.0"/></box></style>
<!-- element with style="Header" -->
<box><leftPen lineColor="#959595"/></box>
```

```xml title="Etendo 27"
<box><leftPen lineWidth="1.0" lineColor="#959595"/></box>
```

`jasper.migrate` ([D1](#d1-jrxml-files-must-be-converted-to-the-jasperreports-7-format)) writes the width. Jaspersoft Studio doesn't: after converting with Studio, look for `<leftPen lineColor=`, `<rightPen lineColor=`, `<topPen lineColor=` and `<bottomPen lineColor=`.

---

### D4. JasperReports libraries and Java API

**When it breaks:** Compile / Runtime · **When:** Post · **How:** Assisted

- **Libraries split.** Jasper 7 moved features to separate libraries. Core brings `jasperreports`, `-jdt`, `-pdf`, `-pdf-core`, `-excel-poi`, `-charts`, `-chart-themes`, `-json`, `-data-adapters`, `-servlets`, `-spring` and `-barcode4j` (with `barcode4j` and ZXing). Remove your module's own copies of these libraries.
- **PDF.** Core no longer brings `com.lowagie:itext:2.1.7`. **OpenPDF** 1.3.43 replaces it and keeps the `com.lowagie.text` packages. If a module adds iText 2.1.7 again, PDF reports fail with `NoSuchMethodError: BaseFont.setIncludeCidSet`. iText 5 (`com.itextpdf`) uses other packages and doesn't conflict. Tagged (accessible) PDFs, with the report property `net.sf.jasperreports.export.pdf.tagged=true`, are not supported: the export fails with `Tagged PDF export is not supported`.
- **JFreeChart.** Core brings only `org.jfree:jfreechart:1.5.4`. The old `jfree:jfreechart:1.0.12` and `jfree:jcommon:1.0.15` were removed: together with 1.5 they make charts fail with `NoSuchMethodError: LegendTitle.setPosition`. In your code, `org.jfree.ui.*` and `org.jfree.util.*` moved to `org.jfree.chart.ui.*` and `org.jfree.chart.util.*`.
- **Commons Collections.** Jasper 7 reads Java beans with `commons-beanutils2`, which needs `commons-collections4` 4.5.0. With an older version, reports that use `JRBeanCollectionDataSource` fail with `NoClassDefFoundError: ConcurrentReferenceHashMap`.
- **Chart classes** moved from `net.sf.jasperreports.engine` to `net.sf.jasperreports.charts`.
- **`JRFillContext`.** `getFillCache(key)` and `setFillCache(key, value)` were replaced by `getFillCache(key, Supplier)`.
- **Report compiler.** Report expressions are compiled with ECJ 3.47.0 at Java 25 level, so they can use Java 25 syntax. ECJ 3.42 and later fail with the compiler that Jasper brings (`NullPointerException` in `ProblemReporter.moduleNotFound`), so core sets its own one in `jasperreports.properties`: `net.sf.jasperreports.compiler.java=org.openbravo.report.jasper.ReportJdtCompiler`. Keep that line if your project has its own copy of the file.
- **Missing fonts.** A report that uses a font the server doesn't have (or `fontName=""`) stopped with `JRFontNotFoundException`. Core now sets `net.sf.jasperreports.awt.ignore.missing.font=true` in `jasperreports.properties`, so the text is printed with a replacement font. Install the font on the server if the report needs that exact one.

---

## Jakarta EE

### J1. `javax.enterprise.*` and `javax.inject.*` → `jakarta.*`

**When it breaks:** Compile · **When:** Post · **How:** Automatic

Jakarta EE 9 renamed the base package from `javax` to `jakarta`. The CDI and injection annotations are the most commonly used ones affected.

#### How to migrate

Replace the following imports wherever they appear:

| Before (Java EE / javax)                             | After (Jakarta EE)                                     |
| ---------------------------------------------------- | ------------------------------------------------------ |
| `import javax.enterprise.context.ApplicationScoped;` | `import jakarta.enterprise.context.ApplicationScoped;` |
| `import javax.enterprise.context.Dependent;`         | `import jakarta.enterprise.context.Dependent;`         |
| `import javax.enterprise.event.Observes;`            | `import jakarta.enterprise.event.Observes;`            |
| `import javax.enterprise.inject.Any;`                | `import jakarta.enterprise.inject.Any;`                |
| `import javax.enterprise.inject.Instance;`           | `import jakarta.enterprise.inject.Instance;`           |
| `import javax.enterprise.inject.Vetoed;`             | `import jakarta.enterprise.inject.Vetoed;`             |
| `import javax.enterprise.inject.spi.Bean;`           | `import jakarta.enterprise.inject.spi.Bean;`           |
| `import javax.enterprise.inject.spi.BeanManager;`    | `import jakarta.enterprise.inject.spi.BeanManager;`    |
| `import javax.enterprise.context.spi.CreationalContext;` | `import jakarta.enterprise.context.spi.CreationalContext;` |
| `import javax.enterprise.util.AnnotationLiteral;`    | `import jakarta.enterprise.util.AnnotationLiteral;`    |
| `import javax.inject.Inject;`                        | `import jakarta.inject.Inject;`                        |

The annotation names and semantics are identical — only the package prefix changes.

!!! info "`javax.servlet.*`, `javax.persistence.*`, and mail imports"
    `javax.servlet.*` moves to `jakarta.servlet.*` in Jakarta EE 9. This applies to both import statements **and** inline fully-qualified names in method signatures and code bodies (e.g., `extends javax.servlet.http.HttpServletResponseWrapper`).

`javax.persistence.*` also moves to `jakarta.persistence.*`:

| Before | After |
| --- | --- |
| `import javax.persistence.PersistenceException;` | `import jakarta.persistence.PersistenceException;` |
| `import javax.persistence.criteria.CriteriaBuilder;` | `import jakarta.persistence.criteria.CriteriaBuilder;` |

For Etendo 27 module builds, mail imports used by application code/tests must also be updated to Jakarta Mail when the classpath provides the Jakarta API:

| Before | After |
| --- | --- |
| `import javax.mail.internet.MimeUtility;` | `import jakarta.mail.internet.MimeUtility;` |

Packages such as `javax.net.ssl.*` and `javax.script.*` are still JDK packages and should **not** be changed.

---

### J2. CDI 4.0: `Instance` has new abstract methods

**When it breaks:** Compile · **When:** Post · **How:** Assisted

Jakarta CDI 4.0 added two abstract methods to `jakarta.enterprise.inject.Instance`: `getHandle()` and `handles()`. Hand-written implementations of `Instance` (typically anonymous classes in tests) fail to compile:

```text
<anonymous ...> is not abstract and does not override abstract method handles() in Instance
```

#### How to migrate

Implement both methods. In test doubles that never use them, follow the pattern used for the other unused methods:

```java
@Override
public Handle<MyBean> getHandle() {
  throw new UnsupportedOperationException();
}

@Override
public Iterable<? extends Handle<MyBean>> handles() {
  throw new UnsupportedOperationException();
}
```

Alternatively, replace the hand-written implementation with a Mockito mock (`mock(Instance.class)`).

---

### J3. Jakarta Servlet 6.0: removed and added interface methods

**When it breaks:** Compile · **When:** Post · **How:** Assisted

Jakarta Servlet 6.0 removed long-deprecated methods from the servlet interfaces and added three new abstract methods to `ServletRequest`. Custom implementations of `HttpServletRequest` or `ServletRequest` must be updated.

#### Removed methods

| Interface            | Method removed                  |
| -------------------- | ------------------------------- |
| `HttpServletRequest` | `isRequestedSessionIdFromUrl()` |
| `ServletRequest`     | `getRealPath(String)`           |
| `HttpSession`        | `getSessionContext()`, with the `HttpSessionContext` class: delete it, see below |

Remove the `@Override` annotation from these methods (or delete them). Keeping the implementations without `@Override` is safe and preserves backwards compatibility for any callers.

```java title="Before"
@Override
public boolean isRequestedSessionIdFromUrl() { return false; }

@Override
public String getRealPath(String path) { return null; }
```

```java title="After"
public boolean isRequestedSessionIdFromUrl() { return false; }

public String getRealPath(String path) { return null; }
```

#### `HttpSessionContext`

`jakarta.servlet.http.HttpSessionContext` and the `HttpSession.getSessionContext()` method were removed in Jakarta Servlet 6.0 (they had been deprecated since Servlet 2.1). The class no longer exists in the API.

##### How to migrate

Remove the import and delete the `getSessionContext()` override entirely. It was always a no-op:

```java title="Before"
import jakarta.servlet.http.HttpSessionContext;

@Override
@Deprecated
public HttpSessionContext getSessionContext() {
    return null;
}
```

```java title="After"
// import removed
// method removed
```

#### Added methods

Three abstract methods were added to `ServletRequest` in Jakarta Servlet 6.0. Implement them to return safe defaults in stub/dummy implementations:

```java title="After"
@Override
public String getRequestId() {
    return "";
}

@Override
public String getProtocolRequestId() {
    return "";
}

@Override
public jakarta.servlet.ServletConnection getServletConnection() {
    return null;
}
```

#### In tests

When test files call `isRequestedSessionIdFromUrl()`, `getRealPath(String)`, or `getSessionContext()` on a variable typed as the servlet interface (`HttpServletRequest`, `ServletRequest`, or `HttpSession`), they fail to compile because those methods were removed from the interface in Jakarta Servlet 6.0.

##### How to migrate

**`isRequestedSessionIdFromUrl()` and `getRealPath(String)` on `HttpServletRequest` / `ServletRequest`**

Remove the assertions entirely — the methods no longer exist on the interface:

```java title="Before"
assertFalse(req.isRequestedSessionIdFromUrl());
// ...
assertNull(req.getRealPath("/any"));
```

```java title="After"
// both lines removed — isRequestedSessionIdFromUrl() and getRealPath() no
// longer exist on the HttpServletRequest / ServletRequest interface
```

**`getSessionContext()` on `HttpSession`**

Remove test methods that verify `getSessionContext()`. The method was removed from `HttpSession` in Jakarta Servlet 6.0 and from `LegacyHttpSessionAdapter` (see `HttpSessionContext` above):

```java title="Before"
@Test
public void getSessionContextShouldReturnNull() {
    assertNull(session.getSessionContext());
}

@Test(expected = IllegalStateException.class)
public void getSessionContextAfterInvalidateShouldThrowException() {
    session.invalidate();
    session.getSessionContext();
}
```

```java title="After"
// both test methods removed — getSessionContext() no longer exists
```

---

## Tests

### T1. Removed Hibernate Criteria types in tests

**When it breaks:** Compile (tests) · **When:** Post · **How:** Automatic

Hibernate 6 removed the legacy criteria types. Test code that still names them fails to compile, even when production code is already migrated.

#### `Criterion` in Mockito matchers and captors

The `org.hibernate.criterion.Criterion` interface was removed in Hibernate 6. Test files that used it as a type argument in Mockito matchers or `ArgumentCaptor` fail to compile because the class no longer exists on the classpath.

##### How to migrate

Replace all occurrences of `Criterion` with `Restriction` (from `org.openbravo.dal.service`). The `Restriction` import is typically already present if the production code under test was already migrated (see [Q1](#q1-orghibernatecriterionrestrictions--orgopenbravodalservicerestrictions)).

```java title="Before (Hibernate 5.x)"
import org.hibernate.criterion.Criterion; // often missing — was resolved transitively

when(criteria.add(any(Criterion.class))).thenReturn(criteria);

ArgumentCaptor<Criterion> captor = ArgumentCaptor.forClass(Criterion.class);
List<Criterion> captured = captor.getAllValues();
```

```java title="After (Hibernate 6.x)"
import org.openbravo.dal.service.Restriction; // already present after Q1

when(criteria.add(any(Restriction.class))).thenReturn(criteria);

ArgumentCaptor<Restriction> captor = ArgumentCaptor.forClass(Restriction.class);
List<Restriction> captured = captor.getAllValues();
```

The same applies to `verify()` calls:

```java title="Before"
verify(criteria, times(2)).add(any(Criterion.class));
```

```java title="After"
verify(criteria, times(2)).add(any(Restriction.class));
```

!!! info "No import to remove"
    Most affected files never had an explicit `import org.hibernate.criterion.Criterion;` — the class was resolved transitively from `hibernate-core`. After removing that dependency the symbol disappears. Simply add (or confirm) the `import org.openbravo.dal.service.Restriction;` line.

#### Unused `import org.hibernate.Criteria`

`org.hibernate.Criteria` (the legacy criteria interface) was removed in Hibernate 6. Test files that carry a leftover `import org.hibernate.Criteria;` fail to compile even when the symbol is never referenced in the code body — the import line alone is enough to break the build.

##### How to migrate

Simply remove the import. The actual criteria work goes through `OBCriteria` (Etendo's JPA-backed wrapper) — no replacement needed:

```java title="Before"
import org.hibernate.Criteria; // unused — but still causes compilation failure
import org.openbravo.dal.service.OBCriteria;
```

```java title="After"
// import org.hibernate.Criteria; removed
import org.openbravo.dal.service.OBCriteria;
```

!!! tip "Quick scan"
    Run `grep -r "import org.hibernate.Criteria" modules/` to find all affected test files in one pass.

---

### T2. `FIN_Utility.isPeriodOpen(...)` now expects `Date`

**When it breaks:** Compile (tests) · **When:** Post · **How:** Assisted

Some module tests still mock the old signature of `FIN_Utility.isPeriodOpen(client, documentType, org, dateAsString)`. In Etendo 27 the method expects a `java.util.Date` as the fourth argument.

#### How to migrate

Update Mockito stubs/verifications to use `Date` matchers:

```java title="Before"
mockedFinUtility.when(() -> FIN_Utility.isPeriodOpen(
    anyString(), anyString(), anyString(), anyString())).thenReturn(true);
```

```java title="After"
mockedFinUtility.when(() -> FIN_Utility.isPeriodOpen(
    anyString(), anyString(), anyString(), any(java.util.Date.class))).thenReturn(true);
```

This applies equally to exact matchers on the document type, for example:

```java title="After"
mockedFinUtility.when(() -> FIN_Utility.isPeriodOpen(
    anyString(), eq("SOO"), anyString(), any(java.util.Date.class))).thenReturn(true);
```

---

### T3. Kafka `Admin.describeTopics()` ambiguous overload in Mockito

**When it breaks:** Compile (tests) · **When:** Post · **How:** Assisted

Kafka 3.x added a second overload `describeTopics(TopicCollection)` alongside the existing `describeTopics(Collection<String>)`. Mockito's untyped `any()` matcher becomes ambiguous when both overloads are present, causing a compilation error.

#### How to migrate

Qualify the matcher with the concrete type to disambiguate:

```java title="Before"
when(mockAdminClient.describeTopics(any())).thenReturn(...);
when(mockAdminClient.describeTopics(any()).all()).thenReturn(...);
```

```java title="After"
when(mockAdminClient.describeTopics(any(java.util.Collection.class))).thenReturn(...);
when(mockAdminClient.describeTopics(any(java.util.Collection.class)).all()).thenReturn(...);
```

No new import is needed — `java.util.Collection` can be used as a fully-qualified name inline.

---

### T4. Integration tests: HTTP test utilities crashing on non-JSON responses

**When it breaks:** Runtime (tests) · **When:** Post · **How:** Assisted

Integration tests that make real HTTP calls (e.g. to `/webhooks/*`) use utility methods that read the response body and parse it as JSON. After the migration, certain error responses may be returned as HTML (Tomcat error pages or authentication-filter redirects) instead of JSON. When the utility method tries to parse HTML as JSON, Jackson throws `JsonParseException: Unexpected character ('<' (code 60))`, and the test fails with an unrelated-looking error that hides the real HTTP status code.

#### How to migrate

Wrap the JSON parse in a `try/catch` so that non-JSON responses produce a meaningful failure message:

```java title="Before — crashes with JsonParseException on HTML responses"
JsonNode jsonNode = objectMapper.readTree(errorContent.toString());
return new WebhookHttpResponse(responseCode, jsonNode.get("message").asText());
```

```java title="After — fails with actionable message on non-JSON body"
String errorBody = errorContent.toString();
try {
    JsonNode jsonNode = objectMapper.readTree(errorBody);
    return new WebhookHttpResponse(responseCode, jsonNode.get("message").asText());
} catch (Exception jsonEx) {
    // Server returned non-JSON (e.g. HTML error page from authentication filter).
    log4j.error("Non-JSON error response (HTTP " + responseCode + "): " + errorBody);
    fail("Expected JSON from endpoint but got HTTP " + responseCode +
        ". Response (first 500 chars): " +
        errorBody.substring(0, Math.min(500, errorBody.length())));
}
```

Also add a null-guard on `getErrorStream()`, which returns `null` when the server returns no error body:

```java title="Null-guard"
java.io.InputStream errorStream = con.getErrorStream();
if (errorStream == null) {
    fail("Server returned HTTP " + responseCode + " with no error body — endpoint may not be reachable");
    return null;
}
```

!!! warning "Root cause: authentication filter intercepting the request"
    An HTML response on an endpoint that should return JSON usually means an authentication or security filter is intercepting the request before it reaches the servlet. For Etendo webhook endpoints (`/webhooks/*`), verify that:

    1. The `WebhookServiceHandler` servlet is registered in `web.xml` at `/webhooks/*`.
    2. Any authentication filter that wraps servlet requests has been fully migrated from `javax.servlet.*` to `jakarta.servlet.*`.
    3. The security bypass for the `/webhooks/*` URL pattern is still active after the migration (check `AD_MODEL_OBJECT_MAPPING` and any filter `url-pattern` excludes).

---

### T5. Tests extending `OBBaseTest` / `WeldBaseTest` must use JUnit 5

**When it breaks:** Runtime (tests) · **When:** Post (on Etendo 26 `OBBaseTest`/`WeldBaseTest` are JUnit 4 only) · **How:** Automatic (OpenRewrite `org.openrewrite.java.testing.junit5.JUnit4to5Migration`, from rewrite-testing-frameworks; not yet part of the Etendo recipes) + Assisted (rules and runners without a direct equivalent)

The core test infrastructure now runs on JUnit 5 (Jupiter). `WeldBaseTest` is JUnit 5 only (`@ExtendWith(ArquillianExtension.class)`); `OBBaseTest` keeps a JUnit 4 compatibility hook, but its cleanup differs. A JUnit 4 test class (`org.junit.Test`) that extends them still compiles and is run by the JUnit Vintage engine, but:

- **`WeldBaseTest` subclasses:** CDI injection never happens and `setUp()` is not called (the override only carries `@BeforeEach`). The core now stops such tests right away with `IllegalStateException: <class> extends WeldBaseTest, which requires JUnit 5 ...`. Without that check they failed with `OBContext.getOBContext() is null`, `WELD-001333: BeanManager method getBeans() is not available after shutdown`, or used a container left over from a previous class.
- **`OBBaseTest` subclasses:** the JUnit 4 cleanup always **rolls back** the DAL transaction, while JUnit 5 (and the Hibernate 5 infrastructure) commit it when the test passes. Tests that rely on that final commit (for example to persist the removal of data they committed earlier) leave data behind.

#### How to migrate

| JUnit 4 | JUnit 5 |
|---|---|
| `org.junit.Test` | `org.junit.jupiter.api.Test` |
| `@Before` / `@After` | `@BeforeEach` / `@AfterEach` |
| `@BeforeClass` / `@AfterClass` | `@BeforeAll` / `@AfterAll` |
| `@Rule ExpectedException` | `assertThrows(...)` |
| `@RunWith(Parameterized.class)`, `ParameterCdiTestRule` | `@ParameterizedTest` + `@MethodSource` / `@ValueSource` (the parameter becomes a method argument) |
| `@Test(expected = X.class)` | `assertThrows(X.class, () -> ...)` |
| `@Ignore` | `@Disabled` |
| `@RunWith(MockitoJUnitRunner.class)` | `@ExtendWith(MockitoExtension.class)` |
| `Assume.assumeThat(...)` | `Assumptions.assumeTrue(...)` |

```java title="Before (JUnit 4)"
@Test
public void testSameReferencedInventoryInDifferentBinsNotPossible() throws Exception {
  ...
  thrown.expect(OBException.class);
  thrown.expectMessage(containsString(" referenced inventory is also located in bin: "));
  new BoxProcessor(refInv, storageDetailsJS, BIN_SPAIN_L03).createAndProcessGoodsMovement();
}
```

```java title="After (JUnit 5)"
@Test
public void testSameReferencedInventoryInDifferentBinsNotPossible() throws Exception {
  ...
  final OBException exception = assertThrows(OBException.class,
      () -> new BoxProcessor(refInv, storageDetailsJS, BIN_SPAIN_L03)
          .createAndProcessGoodsMovement());
  assertThat(exception.getMessage(), containsString(" referenced inventory is also located in bin: "));
}
```

Keep the existing assertion calls (`org.junit.Assert.*` still works in JUnit 5 tests) so that only the test lifecycle changes, not what the test checks. Pure Mockito unit tests that do not extend `OBBaseTest`/`WeldBaseTest` keep working under JUnit 4, but migrating them too is recommended.

#### A subclass `setUp()` replaces `OBBaseTest.setUp()`

`OBBaseTest.setUp()` sets the test user context (`OBContext`). A subclass that declares its own `setUp()` overrides it, in JUnit 4 and JUnit 5 alike, so the base `setUp()` does not run unless the subclass calls it. The core does not log in a test user on its own: a test that replaces `setUp()` without calling `super.setUp()` runs with no `OBContext`.

- A test that uses the database or the DAL calls `super.setUp()` first, then adds its own setup.
- A pure Mockito test that mocks `OBDal`, `OBContext`, `ModelProvider` and similar classes statically uses nothing from the base classes. It should not extend `OBBaseTest` or `WeldBaseTest`: their lifecycle initializes the DAL around the test's own mocks.

```java title="Before"
public class MyHandlerTest extends WeldBaseTest {
  @BeforeEach
  public void setUp() {
    mockedOBDal = mockStatic(OBDal.class);   // base setUp() never runs
  }
}
```

```java title="After (uses the database)"
public class MyHandlerTest extends WeldBaseTest {
  @Override
  @BeforeEach
  public void setUp() throws Exception {
    super.setUp();
    ...
  }
}
```

```java title="After (pure Mockito)"
@ExtendWith(MockitoExtension.class)
public class MyHandlerTest {
  @BeforeEach
  public void setUp() {
    mockedOBDal = mockStatic(OBDal.class);
  }
}
```

#### `MockitoExtension` checks stubbings per test

`@RunWith(MockitoJUnitRunner.class)` is a JUnit 4 runner, so a JUnit 5 class uses `@ExtendWith(MockitoExtension.class)` instead (see the table above). Both default to strict stubs, but they check them differently:

| | `MockitoJUnitRunner` | `MockitoExtension` |
|---|---|---|
| Unused stubbing | Checked once per class, and reported only when the whole class passed. A stubbing in `@Before` is fine if **any** test uses it. | Checked **per test**. A stubbing made in `@BeforeEach` that the test does not use fails it with `UnnecessaryStubbingException`. |
| `when(mock.method(otherArgs))` while `method` is already stubbed with different arguments | Allowed | Fails with `PotentialStubbingProblem` |

So a shared `setUp()` that stubs what only some tests need passes under the runner and fails under the extension, with no change in the code under test. Fix the stubbings with these rules, and avoid `@MockitoSettings(strictness = Strictness.LENIENT)` on the whole class, which also hides stubbings that are really unused:

1. A stubbing that only some tests need moves into those tests (or a helper they call).
2. A stubbing of shared setup that not every test reads stays in `setUp()` and becomes `lenient()`.
3. A second stubbing of a method already stubbed with other arguments uses `doReturn(...).when(mock).method(...)`, which does not call the method.

```java title="Before (fails under MockitoExtension)"
@BeforeEach
void setUp() {
  when(propertiesProvider.getOpenbravoProperties()).thenReturn(props); // only add() tests read it
  when(dal.get(Note.class, NOTE_ID)).thenReturn(note);
}

@Test
void recordIsChecked() {
  when(dal.get(Object.class, RECORD_ID)).thenReturn(record);         // PotentialStubbingProblem
  ...
}
```

```java title="After"
@BeforeEach
void setUp() {
  lenient().when(propertiesProvider.getOpenbravoProperties()).thenReturn(props);
  when(dal.get(Note.class, NOTE_ID)).thenReturn(note);
}

@Test
void recordIsChecked() {
  doReturn(record).when(dal).get(Object.class, RECORD_ID);
  ...
}
```

!!! warning "Suite order is not guaranteed"
    A JUnit 5 `@Suite` runs nested suites first, then JUnit 4 classes, then JUnit 5 classes, whatever the order in `@SelectClasses`. A JUnit 4 `@RunWith(Suite.class)` ran them in the listed order. Tests must not depend on data left by, or absent because of, other tests: commit only what you clean up afterwards, and roll back the rest.

---

### T6. Spock tests: Groovy 4 and Spock 2.3

**When it breaks:** Compile / Runtime (tests) · **When:** Post · **How:** Assisted

Only for modules with their own Spock tests (Groovy test classes in `src-test`). Groovy 3 cannot compile tests on Java 25, so `com.etendoerp.testing.gradleplugin` 27.1.0 adds Groovy 4.0.29, Spock 2.3 and spock-reports 2.5.1 to the project. The tests get them without changes in the module.

#### How to migrate

1. Remove your own Groovy 3 or Spock dependencies (`org.codehaus.groovy:*`, `spock-*` for Groovy 3) from the module's `build.gradle`, if it declares them. Groovy 4 uses the group `org.apache.groovy`.
2. Change the imports of the classes that Groovy 4 moved to another package:

    | Groovy 3 | Groovy 4 |
    |---|---|
    | `groovy.util.XmlSlurper` | `groovy.xml.XmlSlurper` |
    | `groovy.util.XmlParser` | `groovy.xml.XmlParser` |
    | `groovy.util.AntBuilder` | `groovy.ant.AntBuilder` |

    Groovy imports `groovy.util` by default, so a test may use these classes with no import: add the new one.

3. Remove the `report` block from the `runner` section of `SpockConfig.groovy`, if you have that file. Spock 2.3 rejects it (`Cannot find a slot named 'enabled'`) and then finds no Spock test at all:

    ```groovy title="SpockConfig.groovy: remove"
    runner {
        report {
            enabled true
        }
    }
    ```
