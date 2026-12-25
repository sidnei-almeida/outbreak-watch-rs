create table if not exists municipalities (
    id          integer primary key,
    ibge        integer not null unique,
    name        text not null,
    region_id   integer not null,
    region      text not null,
    macroregion text not null,
    latitude    real not null,
    longitude   real not null,
    altitude    real not null,
    area        real not null,
    population  integer not null
);

-- Only weeks with cases. `notified` comes from InfoDengue and `probable` from the federal records, which take longer.
create table if not exists dengue_weekly (
    municipality integer not null references municipalities,
    week         date not null,
    notified     integer not null,
    probable     integer not null,
    primary key (municipality, week)
);

alter table dengue_weekly add column if not exists deaths integer not null default 0;

-- What InfoDengue said about the newest weeks each time we asked. Nobody else keeps this, and with time it shows
-- how much each city's count grows after the first look.
create table if not exists dengue_first_looks (
    seen_on      date not null,
    municipality integer not null references municipalities,
    week         date not null,
    notified     integer not null,
    primary key (seen_on, municipality, week)
);

-- Every forecast stays as it was published, so that it can be judged later. `level` is a municipality or a region.
-- The columns `from_` say what raised or lowered the chance, in log-odds against an average week and place.
create table if not exists forecasts (
    level             text not null check (level in ('municipality', 'region')),
    id                integer not null,
    last_week         date not null,
    chance            real not null check (chance between 0 and 1),
    already           boolean not null,
    cases             integer not null,
    from_own_cases    real not null,
    from_surroundings real not null,
    from_season       real not null,
    from_history      real not null,
    from_place        real not null,
    made_at           timestamptz not null default now(),
    primary key (level, id, last_week)
);

-- Diseases other than dengue: the chance of a busy month, by region, for the four weeks that start in `first_week`.
-- Kept as published, for the same reason. For mpox, every region of a macroregion has the same numbers.
create table if not exists disease_forecasts (
    disease           text not null,
    region_id         integer not null,
    first_week        date not null,
    chance            real not null check (chance between 0 and 1),
    from_own_cases    real not null,
    from_surroundings real not null,
    from_season       real not null,
    from_history      real not null,
    from_place        real not null,
    made_at           timestamptz not null default now(),
    primary key (disease, region_id, first_week)
);

create table if not exists respiratory_weekly (
    municipality   integer not null references municipalities,
    week           date not null,
    virus          text not null,
    cases          integer not null,
    intensive_care integer not null,
    deaths         integer not null,
    primary key (municipality, week, virus)
);

-- By macroregion and year. Any finer, and the few cases could point to a person.
create table if not exists mpox_yearly (
    macroregion text not null,
    year        smallint not null,
    confirmed   integer not null,
    primary key (macroregion, year)
);

-- Only for the whole state, for the same reason.
create table if not exists mpox_weekly (
    week   date primary key,
    cases  integer not null,
    deaths integer not null
);

-- Chikungunya and zika: probable cases from the federal records. They are counted, not forecast.
create table if not exists counted_weekly (
    municipality integer not null references municipalities,
    week         date not null,
    disease      text not null,
    cases        integer not null,
    deaths       integer not null,
    primary key (municipality, week, disease)
);

create table if not exists loads (
    id        integer generated always as identity primary key,
    loaded_at timestamptz not null default now(),
    last_week date not null,
    changed   integer not null
);

-- Every disease with a municipality, in one shape. Dengue here is what InfoDengue heard of, which arrives first.
create or replace view disease_weekly as
    select municipality, week, 'dengue' as disease, notified as cases, deaths from dengue_weekly
    union all select municipality, week, disease, cases, deaths from counted_weekly
    union all select municipality, week, virus, cases, deaths from respiratory_weekly where virus in ('covid', 'influenza', 'rsv');

-- The last day that each federal file covers. They are not all published together.
create table if not exists sources (
    disease text primary key,
    newest  date not null
);

-- The first RSV forecast, before every disease had one in disease_forecasts.
drop table if exists region_forecasts;

-- The start of the last week that is nearly complete: two weeks before InfoDengue's newest, and for the federal files
-- the last week that had ended three weeks before the file did.
create or replace view complete_weeks as
    select 'dengue' as disease, max(last_week) - 14 as week from forecasts
    union all select disease, newest - 27 - extract(dow from newest - 27)::integer from sources;
