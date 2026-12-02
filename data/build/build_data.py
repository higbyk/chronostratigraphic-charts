"""Build data/paleogene.json — the proof-of-concept dataset — from open sources.

Inputs (fetched separately, see README):
  ext/ics-chart/chart.ttl            ICS chart v2026/06, official data repo (CC BY 4.0)
  ext/ics-chart/source/gts2020.ttl   ICS 2020 chart graph incl. GSSP correlation events (CC BY 4.0)
  ext/cgi-timescale/rdf/isc*.ttl     CGI/CSIRO RDF transcriptions of ICS charts 2004-2020 (CC0)
  ext/pyleo/pyleoclim/data/cenogrid.csv  CENOGRID (Westerhold et al. 2020), PANGAEA (CC BY 4.0)

Values that came from papers or APIs (not files) are written below with their source id.
Every number in the output carries a source.

Usage: python3 -I scripts/build_data.py <ext dir> <out json>
"""
import csv, json, sys
import rdflib
from rdflib import URIRef
from rdflib.namespace import RDF, SKOS

EXT, OUT = sys.argv[1], sys.argv[2]

# ---------------------------------------------------------------- sources
SOURCES = [
    dict(id="src:ics-2026-06", short="ICS chart v2026/06", license="CC-BY-4.0",
         citation="International Commission on Stratigraphy. International Chronostratigraphic Chart v2026/06 (data release).",
         url="https://github.com/i-c-stratigraphy/chart"),
    dict(id="src:ics-gssp", short="ICS GSSP data", license="CC-BY-4.0",
         citation="International Commission on Stratigraphy. GSSP boundary levels and correlation events, ICS chart data repository (source/gts2020.ttl).",
         url="https://github.com/i-c-stratigraphy/chart"),
    dict(id="src:cgi-ics-rdf", short="Cox & Richard, ICS chart RDF", license="CC0-1.0",
         citation="Cox, S.J.D. & Richard, S.M. RDF representations of the International Chronostratigraphic Chart, 2004-2020 (CGI-IUGS timescale-data).",
         url="https://github.com/CGI-IUGS/timescale-data",
         notes="Transcriptions of the published charts; spot-check against the chart PDFs before citing."),
    dict(id="src:gts2012-gpts", short="Ogg 2012 (GTS2012)", license="CC-BY-4.0", via="Macrostrat API v2, timescales 22 and 23 (ref_id 180)",
         citation="Ogg, J.G. 2012. Geomagnetic Polarity Time Scale. In Gradstein et al. (eds), The Geologic Time Scale 2012. Elsevier.",
         url="https://macrostrat.org/api/v2/defs/intervals?timescale_id=23"),
    dict(id="src:ck95", short="Cande & Kent 1995", license="facts-from-publication", via="Wikipedia, 'List of geomagnetic reversals' (cites CK95)",
         citation="Cande, S.C. & Kent, D.V. 1995. Revised calibration of the geomagnetic polarity timescale for the Late Cretaceous and Cenozoic. JGR 100(B4): 6093-6095.",
         doi="10.1029/94JB03098", notes="Secondary transcription; verify against CK95 Table 2 before production use."),
    dict(id="src:wade2011", short="Wade et al. 2011", license="facts-from-publication",
         citation="Wade, B.S., Pearson, P.N., Berggren, W.A. & Palike, H. 2011. Review and revision of Cenozoic tropical planktonic foraminiferal biostratigraphy and calibration to the geomagnetic polarity and astronomical time scale. Earth-Science Reviews 104: 111-142. Table 1 (CK95 basis).",
         doi="10.1016/j.earscirev.2010.09.003"),
    dict(id="src:mikrotax", short="pforams@mikrotax", license="see-site",
         citation="pforams@mikrotax: Globorotalia truncatulinoides, biostratigraphic distribution (data source Wade et al. 2011).",
         url="https://www.mikrotax.org/system/index.php?id=104136"),
    dict(id="src:dowsett1988", short="Dowsett 1988", license="CC-BY-4.0",
         citation="Dowsett, H.J. 1988. Diachrony of late Neogene microfossils in the southwest Pacific Ocean: application of the graphic correlation method. Paleoceanography 3: 209-222. Dataset: PANGAEA.",
         doi="10.1594/PANGAEA.726853"),
    dict(id="src:cenogrid", short="Westerhold et al. 2020 (CENOGRID)", license="CC-BY-4.0", via="Pyleoclim bundled copy (pyleoclim/data/cenogrid.csv)",
         citation="Westerhold, T. et al. 2020. An astronomically dated record of Earth's climate and its predictability over the last 66 million years. Science 369: 1383-1387. Data: CENOGRID, PANGAEA.",
         doi="10.1594/PANGAEA.917660"),
    dict(id="src:this-poc", short="Derived in this project", license="CC-BY-4.0",
         citation="Derived in this proof of concept (method stated in the calibration note)."),
]

REGIONS = [
    dict(id="region:global", name="Global"),
    dict(id="region:low-latitude", name="Low latitudes (tropical-subtropical)", parent="region:global"),
    dict(id="region:atlantic", name="Atlantic Ocean", parent="region:global"),
    dict(id="region:north-atlantic", name="North Atlantic", parent="region:atlantic"),
    dict(id="region:pacific", name="Pacific Ocean", parent="region:global"),
    dict(id="region:sw-pacific", name="Southwest Pacific, 20-35°S", parent="region:pacific"),
]

SCHEMES = [
    dict(id="scheme:ics", name="ICS International Chronostratigraphic Chart", kind="chronostratigraphic",
         ranks=["Period", "Epoch", "Age"], region="region:global", source="src:ics-2026-06",
         attributes={"ratifiedGSSP": "boolean"}),
    dict(id="scheme:gpts", name="Geomagnetic Polarity Time Scale (C-sequence)", kind="magnetostratigraphic",
         ranks=["Chron", "Subchron"], region="region:global", source="src:gts2012-gpts",
         attributes={"polarity": "string"}),
    dict(id="scheme:wade2011", name="Tropical planktic foraminiferal zones (Wade et al. 2011)", kind="biostratigraphic",
         ranks=["Zone"], region="region:low-latitude", source="src:wade2011",
         attributes={"zoneType": "string"}),
]

# ---------------------------------------------------------------- ICS chart (2026/06)
STAGES = ["Danian", "Selandian", "Thanetian", "Ypresian", "Lutetian", "Bartonian", "Priabonian", "Rupelian", "Chattian"]
HZ = lambda s: f"ics:base-{s}"
g = rdflib.Graph(); g.parse(f"{EXT}/ics-chart/chart.ttl", format="turtle")
GTSD = rdflib.Namespace("https://data.stratigraphy.org/data/gts/")
GTS = rdflib.Namespace("http://resource.geosciml.org/ontology/timescale/gts#")
TIME = rdflib.Namespace("http://www.w3.org/2006/time#")
SCHEMA = rdflib.Namespace("https://schema.org/")
version = str(next(g.objects(None, rdflib.OWL.versionInfo)))
assert version == "2026-06", version

def ics(name):
    c = GTSD[name]
    begin = float(g.value(g.value(c, TIME.hasBeginning), GTSD.inMYA))
    end = float(g.value(g.value(c, TIME.hasEnd), GTSD.inMYA))
    return dict(begin=begin, end=end, color=str(g.value(c, SCHEMA.color)),
                ratified=str(g.value(c, GTS.ratifiedGSSP)) == "true",
                rank=str(g.value(c, GTS.rank)).rsplit("/", 1)[-1])

units, horizons = [], {}
def horizon(id, name, kind, **kw):
    horizons[id] = dict(id=id, name=name, kind=kind, **kw)

gssp_g = rdflib.Graph(); gssp_g.parse(f"{EXT}/ics-chart/source/gts2020.ttl", format="turtle")
ISC = "http://resource.geosciml.org/classifier/ics/ischart/"
CGI_BOUND = {"Danian": "BaseCenozoic", "Ypresian": "BaseEocene", "Rupelian": "BaseOligocene", "Aquitanian": "BaseNeogene"}
def gssp_info(stage):
    sp = URIRef(ISC + CGI_BOUND.get(stage, "Base" + stage) + "SP")
    loc = gssp_g.value(sp, rdflib.RDFS.comment)
    if loc is None: return None
    level = gssp_g.value(sp, GTS.boundaryLevel)
    rat = str(gssp_g.value(sp, GTS.ratifiedGSSP)) == "true"
    return dict(locality=str(loc), level=str(level) if level else None, ratified=rat, source="src:ics-gssp")

for s in STAGES + ["Aquitanian"]:
    info = gssp_info(s)
    horizon(HZ(s), f"Base of {s}", "boundary", **({"gssp": info} if info else {}),
            links=[dict(system="ics", id=f"Base{s}")])

ics2026 = {s: ics(s) for s in STAGES}
for i, s in enumerate(STAGES):
    nxt = STAGES[i + 1] if i + 1 < len(STAGES) else "Aquitanian"
    parent = "ics:Paleocene" if i < 3 else "ics:Eocene" if i < 7 else "ics:Oligocene"
    units.append(dict(id=f"ics:{s}", scheme="scheme:ics", name=s, rank="Age", parent=parent,
                      base=HZ(s), top=HZ(nxt), attributes={"ratifiedGSSP": ics2026[s]["ratified"]},
                      links=[dict(system="ics", id=s, url=f"https://data.stratigraphy.org/data/gts/{s}")],
                      display=dict(color=ics2026[s]["color"])))
for name, b, t, parent, rank in [("Paleogene", "Danian", "Aquitanian", None, "Period"),
                                  ("Paleocene", "Danian", "Ypresian", "ics:Paleogene", "Epoch"),
                                  ("Eocene", "Ypresian", "Rupelian", "ics:Paleogene", "Epoch"),
                                  ("Oligocene", "Rupelian", "Aquitanian", "ics:Paleogene", "Epoch")]:
    info = ics(name)
    u = dict(id=f"ics:{name}", scheme="scheme:ics", name=name, rank=rank, base=HZ(b), top=HZ(t),
             display=dict(color=info["color"]), links=[dict(system="ics", id=name)])
    if parent: u["parent"] = parent
    units.append(u)

# Frames: one per distinct ICS chart version.
frames = []
f2026 = [dict(horizon=HZ(s), ma=ics2026[s]["begin"], source="src:ics-2026-06") for s in STAGES]
f2026.append(dict(horizon=HZ("Aquitanian"), ma=ics2026["Chattian"]["end"], source="src:ics-2026-06"))
frames.append(dict(id="frame:ics-2026-06", name="ICS chart v2026/06", anchors=f2026))

CGI_NAMES = {"Danian": ["BaseCenozoic", "BasePaleogene"], "Ypresian": ["BaseEocene"], "Rupelian": ["BaseOligocene"],
             "Aquitanian": ["BaseNeogene"]}
def cgi_version(path):
    gg = rdflib.Graph(); gg.parse(path, format="turtle")
    out = {}
    for s in STAGES + ["Aquitanian"]:
        for n in CGI_NAMES.get(s, ["Base" + s]):
            b = URIRef(ISC + n); pos = None
            for p, o in gg.predicate_objects(b):
                if str(p).endswith(("temporalPosition", "inTemporalPosition")): pos = o
            if pos is None: continue
            val = unc = None
            for p, o in gg.predicate_objects(pos):
                if str(p).endswith(("#value", "/value", "numericPosition")): val = float(o)
                if str(p).endswith("positionalUncertainty"):
                    for p2, o2 in gg.predicate_objects(o):
                        if str(p2).endswith(("value", "numericValue")): unc = float(o2)
            out[s] = (val, unc); break
    return out

for ver, fname in [("2004", "isc2004.ttl"), ("2012", "isc2012.ttl"), ("2016-12", "isc2016-12-time.ttl"), ("2020", "isc2020.ttl")]:
    v = cgi_version(f"{EXT}/cgi-timescale/rdf/{fname}")
    anchors = []
    for s, (ma, pm) in v.items():
        a = dict(horizon=HZ(s), ma=ma, source="src:cgi-ics-rdf")
        if pm: a["pm"] = pm
        anchors.append(a)
    assert len(anchors) == 10, (ver, v)
    frames.append(dict(id=f"frame:ics-{ver}", name=f"ICS chart {ver}", anchors=anchors))

# ---------------------------------------------------------------- GPTS
# GTS2012 subchrons (older bound, younger bound), via Macrostrat timescale 23 / 22.
GTS2012 = {  # name: (base, top, polarity, next-younger chron whose base is our top)
    "C6Cn.2n": (23.04, 22.902, "N", "C6Cn.1r"),
    "C13n": (33.705, 33.157, "N", "C12r"), "C13r": (34.999, 33.705, "R", "C13n"), "C15n": (35.294, 34.999, "N", "C13r"),
    "C18r": (41.154, None, "R", None),  # base of C18 (= base of C18r) from timescale 22
    "C21r": (48.566, 47.349, "R", "C21n"), "C21n": (47.349, 45.724, "N", "C20r"),
    "C24r": (57.101, 53.983, "R", "C24n.3n"), "C25n": (57.656, 57.101, "N", "C24r"), "C25r": (58.959, 57.656, "R", "C25n"),
    "C26n": (59.237, 58.959, "N", "C25r"), "C26r": (62.221, 59.237, "R", "C26n"), "C27n": (62.517, 62.221, "N", "C26r"),
    "C29n": (65.688, 64.958, "N", "C28r"), "C29r": (66.398, 65.688, "R", "C29n"), "C30n": (68.196, 66.398, "N", "C29r"),
}
GB = lambda c: f"gpts:base-{c}"
gts_anchor = {}
for c, (base, top, pol, nxt) in GTS2012.items():
    horizon(GB(c), f"Base of Chron {c}", "reversal")
    gts_anchor[GB(c)] = base
    if nxt:
        horizon(GB(nxt), f"Base of Chron {nxt}", "reversal")
        gts_anchor.setdefault(GB(nxt), top)
        units.append(dict(id=f"gpts:{c}", scheme="scheme:gpts", name=c, rank="Subchron", base=GB(c), top=GB(nxt),
                          attributes={"polarity": pol}))
frames.append(dict(id="frame:gts2012-gpts", name="GTS2012 GPTS (Ogg 2012)",
                   anchors=[dict(horizon=h, ma=m, source="src:gts2012-gpts") for h, m in sorted(gts_anchor.items(), key=lambda x: x[1])]))

# CK95 reversal ages (normal intervals: older, younger).
CK95_NORMAL = {"C13n": (33.545, 33.058), "C15n": (34.940, 34.655), "C24n.3n": (53.347, 52.903), "C25n": (56.391, 55.904),
               "C26n": (57.911, 57.554), "C29n": (64.745, 63.976), "C30n": (67.610, 65.578)}
ck = {GB("C13n"): 33.545, GB("C12r"): 33.058, GB("C13r"): 34.655, GB("C15n"): 34.940,
      GB("C24n.3n"): 53.347, GB("C24r"): 55.904, GB("C25n"): 56.391, GB("C25r"): 57.554, GB("C26n"): 57.911,
      GB("C29n"): 64.745, GB("C28r"): 63.976, GB("C29r"): 65.578, GB("C30n"): 67.610}
for h in ck:
    horizons.setdefault(h, dict(id=h, name=f"Base of Chron {h.split('base-')[1]}", kind="reversal"))
frames.append(dict(id="frame:ck95", name="Cande & Kent 1995 GPTS",
                   anchors=[dict(horizon=h, ma=m, source="src:ck95") for h, m in sorted(ck.items(), key=lambda x: x[1])]))
# Wade et al. 2011 Table 1 works on CK95 and also places the epoch boundaries in that frame.
frames.append(dict(id="frame:wade2011", name="Wade et al. 2011, Table 1 (CK95 basis)", extends="frame:ck95",
                   anchors=[dict(horizon=HZ("Ypresian"), ma=55.5, source="src:wade2011"),
                            dict(horizon=HZ("Rupelian"), ma=33.7, source="src:wade2011")]))

# ---------------------------------------------------------------- bioevents and zones
def pf(event, taxon, scheme=None):
    slug = taxon.replace(" ", "_")
    hid = f"pf:{'B' if event == 'base' else 'T'}-{slug}"
    extra = {"scheme": scheme} if scheme else {}
    horizon(hid, f"{'Base' if event == 'base' else 'Top'} of {taxon}", "bioevent",
            bioevent=dict(taxon=taxon, event=event,
                          taxonLink=dict(system="mikrotax", id=slug, url=f"https://www.mikrotax.org/pforams/cenozoic/{slug}")), **extra)
    return hid

WADE = [  # zone, datum event, taxon, age (Ma, CK95)
    ("P5", "top", "Globanomalina pseudomenardii", 55.9),
    ("E1", "base", "Acarinina sibaiyaensis", 55.5),
    ("E2", "base", "Pseudohastigerina wilcoxensis", 55.4),
    ("E3", "top", "Morozovella velascoensis", 54.5),
    ("E4", "base", "Morozovella formosa", 54.0),
    ("O1", "top", "Hantkenina alabamensis", 33.7),
]
calibrations = []
zone_base = {}
for zone, ev, taxon, ma in WADE:
    hid = pf(ev, taxon, "scheme:wade2011"); zone_base[zone] = hid
    calibrations.append(dict(id=f"cal:wade2011:{zone}", horizon=hid, region="region:low-latitude", source="src:wade2011",
                             status="accepted", position=dict(kind="age", ma=ma, frame="frame:wade2011"),
                             note=f"Defines the base of Zone {zone}."))
for zone, nxt in [("P5", "E1"), ("E1", "E2"), ("E2", "E3"), ("E3", "E4")]:
    units.append(dict(id=f"pfz:{zone}", scheme="scheme:wade2011", name=zone, rank="Zone",
                      base=zone_base[zone], top=zone_base[nxt]))

# Diachronous datum: Globorotalia truncatulinoides first occurrence.
gt = pf("base", "Globorotalia truncatulinoides")
calibrations += [
    dict(id="cal:dowsett1988:truncatulinoides", horizon=gt, region="region:sw-pacific", source="src:dowsett1988",
         status="accepted", position=dict(kind="age", ma=2.4, frame="frame:dowsett1988"),
         note="'approximately 2.4 Ma between 20 and 35 degrees S in the southwest Pacific, ~0.5 m.y. earlier than elsewhere'."),
    dict(id="cal:mikrotax:truncatulinoides", horizon=gt, region="region:atlantic", source="src:mikrotax",
         status="accepted", position=dict(kind="age", ma=1.9, frame="frame:wade2011-neogene"),
         note="'near top of PL6 [Atl.] zone (90% up, 1.9Ma, in Gelasian stage)'."),
]
frames += [dict(id="frame:dowsett1988", name="Dowsett 1988, ages as published", anchors=[]),
           dict(id="frame:wade2011-neogene", name="Wade et al. 2011 Neogene ages as published", anchors=[])]

# ---------------------------------------------------------------- chemostratigraphy (CENOGRID)
rows = [(float(a), float(b), float(c)) for a, b, c in list(csv.reader(open(f"{EXT}/pyleo/pyleoclim/data/cenogrid.csv")))[1:] if a and b and c]
pg = [r for r in rows if 23.0 <= r[0] <= 66.5]
# CIE onset: the last pre-excursion sample and the first excursion sample bracket it (a sampling gap spans it).
win = [r for r in rows if 55.7 <= r[0] <= 56.1]
exc = max(r[0] for r in win if r[1] < -1.0)            # oldest excursion sample (d13C < -1 permil)
pre = min(r[0] for r in win if r[0] > exc)              # next older sample
cie_ma, cie_pm = round((exc + pre) / 2, 3), round((pre - exc) / 2, 3)
horizon("chemo:CIE-PETM", "PETM onset (carbon isotope excursion)", "chemo-event")
frames.append(dict(id="frame:cenogrid", name="CENOGRID tuned time (Westerhold et al. 2020)",
                   anchors=[dict(horizon="chemo:CIE-PETM", ma=cie_ma, pm=cie_pm, source="src:this-poc")]))
cie_note = (f"Bracketed in CENOGRID benthic d13C between the oldest excursion sample ({exc} Ma) "
            f"and the next older sample ({pre} Ma); midpoint +- half-gap.")

series = [
    dict(id="series:cenogrid-d13c", name="CENOGRID benthic δ13C", variable="d13C", unit="permil VPDB",
         region="region:global", source="src:cenogrid", frame="frame:cenogrid", points=[[r[0], r[1]] for r in pg]),
    dict(id="series:cenogrid-d18o", name="CENOGRID benthic δ18O", variable="d18O", unit="permil VPDB",
         region="region:global", source="src:cenogrid", frame="frame:cenogrid", points=[[r[0], r[2]] for r in pg]),
]

# ---------------------------------------------------------------- GSSP correlation calibrations (from ICS data)
def gssp_cal(stage, position, use, status="accepted"):
    """`use` selects the ICS correlation event this calibration encodes (substring match)."""
    sp = URIRef(ISC + CGI_BOUND.get(stage, "Base" + stage) + "SP")
    events = [" ".join(str(o).split()) for o in gssp_g.objects(sp, GTS.correlationEvent)]
    chosen = [e for e in events if use in e]
    assert len(chosen) == 1, (stage, use, events)
    calibrations.append(dict(id=f"cal:gssp:{stage}", horizon=HZ(stage), region="region:global", source="src:ics-gssp",
                             status=status, position=position, note=chosen[0]))
gssp_cal("Selandian", dict(kind="offset", ref=GB("C26r"), myr=0.63, pm=0.02), "30 precession")  # 30 precession cycles above top of C27n
gssp_cal("Thanetian", dict(kind="coeval", ref=GB("C26n")), "C26n")
gssp_cal("Ypresian", dict(kind="coeval", ref="chemo:CIE-PETM"), "Carbon Isotope")
gssp_cal("Lutetian", dict(kind="between", older=GB("C21r"), younger=GB("C21n"), fraction=0.5), "middle of polarity Chron C21r")
gssp_cal("Bartonian", dict(kind="coeval", ref=GB("C18r")), "C18r", status="provisional")
gssp_cal("Rupelian", dict(kind="coeval", ref=zone_base["O1"]), "Hantkenina")
gssp_cal("Aquitanian", dict(kind="coeval", ref=GB("C6Cn.2n")), "C6Cn.2n")
calibrations.append(dict(id="cal:cenogrid:cie", horizon="chemo:CIE-PETM", region="region:global", source="src:this-poc",
                         status="provisional", position=dict(kind="age", ma=cie_ma, pm=cie_pm, frame="frame:cenogrid"),
                         note=cie_note))

constraints = [dict(id="k:E1-is-Eocene", kind="not-older-than", a=zone_base["E1"], b=HZ("Ypresian"), source="src:wade2011",
                    note="Zone E1 is an Eocene zone, so its base cannot predate the base of the Eocene")]

models = [
    dict(id="model:ics-2004", name="ICS chart 2004", frames=["frame:ics-2004"]),
    dict(id="model:ics-2012", name="ICS chart 2012", frames=["frame:ics-2012"]),
    dict(id="model:ics-2016-12", name="ICS chart 2016/12", frames=["frame:ics-2016-12"]),
    dict(id="model:ics-2020", name="ICS chart 2020", frames=["frame:ics-2020"]),
    dict(id="model:ics-2026-06", name="ICS chart 2026/06", frames=["frame:ics-2026-06"]),
    dict(id="model:gts2012", name="GTS2012 (chart 2012 + GTS2012 polarity)", frames=["frame:ics-2012", "frame:gts2012-gpts"]),
    dict(id="model:mixed-2026-gpts2012", name="Mixed (chart 2026/06 + GTS2012 polarity)",
         frames=["frame:ics-2026-06", "frame:gts2012-gpts"]),
    dict(id="model:cenogrid", name="CENOGRID tuned time", frames=["frame:cenogrid"]),
    dict(id="model:as-published", name="Ages as published (no conversion)", frames=["frame:dowsett1988", "frame:wade2011-neogene"]),
]

ds = dict(
    release=dict(id="release:poc-paleogene-0.1", title="Paleogene proof of concept", version="0.1.0", issued="2026-11-26",
                 sources=[s["id"] for s in SOURCES]),
    sources=SOURCES, regions=REGIONS, schemes=SCHEMES, units=units, horizons=list(horizons.values()),
    calibrations=calibrations, frames=frames, models=models, series=series, constraints=constraints)
json.dump(ds, open(OUT, "w"), ensure_ascii=False)
print(f"wrote {OUT}: {len(units)} units, {len(horizons)} horizons, {len(calibrations)} calibrations, "
      f"{len(frames)} frames, {len(series)} series ({len(pg)} pts each); CIE onset {cie_ma} ± {cie_pm} Ma")
