// SEMINARSKA NALOGA - MongoDB
// Luka Košuta
// Vsebinska analiza videoposnetkov o prehrani,
// treningu in zdravju

use("seminarska");

const videi = ["v01", "v02", "v03", "v04"];

// 1. Stevilo besed po videoposnetkih

db.besede.aggregate([
    {
        $group: {
            _id: "$video_id",
            stevilo_besed: { $sum: 1 }
        }
    },
    { $sort: { _id: 1 } }
]);

// 2. Stevilo stavkov po videoposnetkih

db.stavki.aggregate([
    {
        $group: {
            _id: "$video_id",
            stevilo_stavkov: { $sum: 1 }
        }
    },
    { $sort: { _id: 1 } }
]);

// 3. Deset najpogostejsih lem za vsak video

for (const id of videi) {
    const rezultati = db.besede.aggregate([
        { $match: { video_id: id } },
        {
            $group: {
                _id: "$lema",
                pogostost: { $sum: 1 }
            }
        },
        { $sort: { pogostost: -1, _id: 1 } },
        { $limit: 10 },
        {
            $project: {
                _id: 0,
                lema: "$_id",
                pogostost: 1
            }
        }
    ]).toArray();

    db.analize.updateOne(
        { video_id: id, tip_analize: "pogostost_besed" },
        { $set: { rezultati: rezultati } },
        { upsert: true }
    );

    print(id);
    printjson(rezultati);
}

// 4. TF-IDF analiza kljucnih besed
// TF = pogostost besede v videu
// DF = stevilo videov, ki vsebujejo besedo
// IDF = ln(4 / DF)

for (const id of videi) {
    const rezultati = db.besede.aggregate([
        {
            $group: {
                _id: {
                    lema: "$lema",
                    video_id: "$video_id"
                },
                tf: { $sum: 1 }
            }
        },
        {
            $group: {
                _id: "$_id.lema",
                df: { $sum: 1 },
                videi: {
                    $push: {
                        video_id: "$_id.video_id",
                        tf: "$tf"
                    }
                }
            }
        },
        { $unwind: "$videi" },
        { $match: { "videi.video_id": id } },
        {
            $project: {
                _id: 0,
                lema: "$_id",
                tf: "$videi.tf",
                df: 1,
                idf: {
                    $ln: { $divide: [4, "$df"] }
                },
                tf_idf: {
                    $multiply: [
                        "$videi.tf",
                        { $ln: { $divide: [4, "$df"] } }
                    ]
                }
            }
        },
        { $sort: { tf_idf: -1, lema: 1 } },
        { $limit: 10 }
    ]).toArray();

    db.analize.updateOne(
        { video_id: id, tip_analize: "TF-IDF" },
        {
            $set: {
                metoda: "TF-IDF",
                kljucne_besede: rezultati
            }
        },
        { upsert: true }
    );

    print(id);
    printjson(rezultati);
}

// 5. Analiza besednih vrst

for (const id of videi) {
    const rezultati = db.besede.aggregate([
        { $match: { video_id: id } },
        {
            $group: {
                _id: "$del_govora",
                stevilo: { $sum: 1 }
            }
        },
        { $sort: { stevilo: -1 } },
        {
            $project: {
                _id: 0,
                del_govora: "$_id",
                stevilo: 1
            }
        }
    ]).toArray();

    db.analize.updateOne(
        { video_id: id, tip_analize: "besedne_vrste" },
        { $set: { rezultati: rezultati } },
        { upsert: true }
    );

    print(id);
    printjson(rezultati);
}

// 6. Analiza dolzine stavkov

for (const id of videi) {
    const rezultati = db.stavki.aggregate([
        { $match: { video_id: id } },
        {
            $group: {
                _id: null,
                stevilo_stavkov: { $sum: 1 },
                najkrajsi_stavek: { $min: "$stevilo_besed" },
                najdaljsi_stavek: { $max: "$stevilo_besed" },
                povprecna_dolzina: { $avg: "$stevilo_besed" }
            }
        },
        {
            $project: {
                _id: 0,
                stevilo_stavkov: 1,
                najkrajsi_stavek: 1,
                najdaljsi_stavek: 1,
                povprecna_dolzina: {
                    $round: ["$povprecna_dolzina", 2]
                }
            }
        }
    ]).toArray();

    db.analize.updateOne(
        { video_id: id, tip_analize: "analiza_stavkov" },
        { $set: { rezultati: rezultati } },
        { upsert: true }
    );

    print(id);
    printjson(rezultati);
}

// 7. Dolocitev tem videoposnetkov

const teme = {
    v01: ["športna prehrana", "zdravje", "regeneracija"],
    v02: ["prehrana", "mišična masa", "trening"],
    v03: ["tek", "trening moči", "preprečevanje poškodb"],
    v04: ["imunski sistem", "mišice", "zdravje"]
};

for (const id of videi) {
    const analiza = db.analize.findOne({
        video_id: id,
        tip_analize: "TF-IDF"
    });

    db.analize.updateOne(
        { video_id: id, tip_analize: "TF-IDF" },
        { $set: { teme: teme[id] } }
    );

    db.videoposnetki.updateOne(
        { video_id: id },
        {
            $set: {
                teme: teme[id],
                kljucne_besede: analiza.kljucne_besede.map(
                    b => b.lema
                )
            }
        }
    );
}

// 8. Besede, ki se pojavljajo v vseh stirih videih

db.besede.aggregate([
    {
        $group: {
            _id: "$lema",
            videi: { $addToSet: "$video_id" },
            pogostost: { $sum: 1 }
        }
    },
    { $match: { videi: { $size: 4 } } },
    { $sort: { pogostost: -1 } },
    {
        $project: {
            _id: 0,
            lema: "$_id",
            pogostost: 1
        }
    }
]);

// 9. Znacilne kljucne besede posameznih videov

db.analize.aggregate([
    { $match: { tip_analize: "TF-IDF" } },
    { $unwind: "$kljucne_besede" },
    { $match: { "kljucne_besede.df": 1 } },
    {
        $group: {
            _id: "$video_id",
            besede: { $push: "$kljucne_besede.lema" }
        }
    },
    { $sort: { _id: 1 } }
]);

// 10. Primerjava kljucnih besed med pari videov

for (let i = 0; i < videi.length; i++) {
    for (let j = i + 1; j < videi.length; j++) {

        const a = db.videoposnetki.findOne({
            video_id: videi[i]
        });

        const b = db.videoposnetki.findOne({
            video_id: videi[j]
        });

        const skupne = a.kljucne_besede.filter(
            beseda => b.kljucne_besede.includes(beseda)
        );

        printjson({
            video1: videi[i],
            video2: videi[j],
            skupne_besede: skupne,
            stevilo_skupnih: skupne.length
        });
    }
}

// 11. Iskalna poizvedba - kljucna beseda

db.videoposnetki.find(
    { kljucne_besede: "prehrana" },
    { _id: 0, video_id: 1, naslov: 1 }
);

// 12. Iskalna poizvedba - vec kljucnih besed

db.videoposnetki.find(
    {
        kljucne_besede: {
            $in: ["mišica", "masa", "tek"]
        }
    },
    { _id: 0, video_id: 1, naslov: 1 }
);

// 13. Iskalna poizvedba - iskanje po naslovu

db.videoposnetki.find(
    { naslov: { $regex: "mišic", $options: "i" } },
    { _id: 0, video_id: 1, naslov: 1 }
);

// 14. Iskalna poizvedba - iskanje po datumu

db.videoposnetki.find(
    { datum: { $gte: "2024-01-01" } },
    { _id: 0, naslov: 1, datum: 1 }
);

// 15. Iskalna poizvedba - iskanje po stavkih

db.stavki.find(
    { besedilo: { $regex: "trening", $options: "i" } },
    { _id: 0, video_id: 1, besedilo: 1 }
).limit(5);

// 16. Iskanje po temi
db.videoposnetki.find(
    { teme: "zdravje" },
    { _id: 0, naslov: 1, teme: 1 }
);

// 17. Iskanje po temi in vrsti
db.videoposnetki.find(
    {
        teme: "zdravje",
        vrsta: "informativni prispevek"
    },
    { _id: 0, naslov: 1, vrsta: 1, teme: 1 }
);

// 18. Iskanje po temi in datumu
db.videoposnetki.find(
    {
        teme: "zdravje",
        datum: { $gte: "2020-01-01" }
    },
    { _id: 0, naslov: 1, datum: 1, teme: 1 }
);
// 19. Najpogostejše skupne besede vseh štirih videoposnetkov

db.besede.aggregate([
  {
    $group: {
      _id: "$lema",
      videi: { $addToSet: "$video_id" },
      skupaj: { $sum: 1 }
    }
  },
  {
    $match: {
      videi: { $size: 4 }
    }
  },
  { $sort: { skupaj: -1 } },
  { $limit: 10 }
]);