import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { writeFile } from 'node:fs/promises';

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// ==========================================
// HASŁA TESTOWE
// ==========================================

const passwords = {
    manager: 'Kierownik123',
    employee: 'Pracownik123',
    outsider: 'Gosc123456'
};

// ==========================================
// PLACÓWKI I SALE
// ==========================================

// Dane sal:
// nazwa, typ, pojemność, m2, wysokość,
// piętro, dostępność publiczna

const facilities = [
    {
        key: 'unit01',
        login: 'ant',
        name: 'Akademia Nauk Technicznych',
        city: 'Kraków',
        type: 'uczelnia',

        rooms: [
            ['Aula Kopernika', 'Aula', 320, 420, 7.2, '0', true],
            ['Aula Tesli', 'Aula', 180, 240, 5.8, '0', true],
            ['Sala A101', 'Wykładowa', 60, 110, 3.6, '1', false],
            ['Sala A102', 'Wykładowa', 45, 85, 3.4, '1', false],
            ['Laboratorium sieciowe', 'Laboratorium', 24, 78, 3.2, '2', false],
            ['Laboratorium programowania', 'Laboratorium', 30, 95, 3.2, '2', false],
            ['Sala rady uczelni', 'Zarządu', 20, 65, 3.4, '3', false],
            ['Sala projektowa A305', 'Warsztatowa', 16, 48, 3.0, '3', false]
        ]
    },

    {
        key: 'unit02',
        login: 'wsbiz',
        name: 'Wyższa Szkoła Biznesu i Zarządzania',
        city: 'Warszawa',
        type: 'uczelnia',

        rooms: [
            ['Aula główna', 'Aula', 240, 340, 6.5, '0', true],
            ['Sala ekonomii B101', 'Wykładowa', 50, 95, 3.4, '1', false],
            ['Sala marketingu B102', 'Wykładowa', 40, 78, 3.2, '1', false],
            ['Laboratorium finansowe', 'Laboratorium', 26, 82, 3.2, '2', false],
            ['Sala MBA', 'Konferencyjna', 28, 72, 3.5, '3', true],
            ['Sala senatu', 'Zarządu', 18, 60, 3.2, '3', false]
        ]
    },

    {
        key: 'unit03',
        login: 'pai',
        name: 'Podhalańska Akademia Informatyki',
        city: 'Nowy Targ',
        type: 'uczelnia',

        rooms: [
            ['Aula Podhalańska', 'Aula', 200, 290, 6.0, '0', true],
            ['Laboratorium cyberbezpieczeństwa', 'Laboratorium', 20, 70, 3.2, '1', false],
            ['Laboratorium systemów Linux', 'Laboratorium', 24, 80, 3.2, '1', false],
            ['Laboratorium grafiki 3D', 'Laboratorium', 18, 65, 3.3, '2', false],
            ['Sala wykładowa 201', 'Wykładowa', 48, 90, 3.5, '2', false],
            ['Sala projektów studenckich', 'Warsztatowa', 24, 68, 3.1, '2', false],
            ['Sala konferencyjna Rektoratu', 'Konferencyjna', 16, 52, 3.2, '3', true]
        ]
    },

    {
        key: 'unit04',
        login: 'aurora',
        name: 'Hotel Grand Aurora *****',
        city: 'Zakopane',
        type: 'hotel',

        rooms: [
            ['Sala balowa Aurora', 'Bankietowa', 350, 540, 8.0, '0', true],
            ['Panorama Tatr', 'Konferencyjna', 120, 210, 4.8, '1', true],
            ['Sala Górska', 'Konferencyjna', 65, 125, 3.8, '1', true],
            ['Royal VIP Lounge', 'VIP', 18, 64, 3.4, '2', true],
            ['Sala spotkań biznesowych', 'Zarządu', 12, 42, 3.0, '2', true]
        ]
    },

    {
        key: 'unit05',
        login: 'bursztyn',
        name: 'Hotel Bursztynowy Pałac ****',
        city: 'Gdańsk',
        type: 'hotel',

        rooms: [
            ['Sala Bursztynowa', 'Bankietowa', 220, 360, 6.5, '0', true],
            ['Sala Bałtycka', 'Konferencyjna', 90, 165, 4.2, '1', true],
            ['Sala Neptuna', 'Konferencyjna', 40, 90, 3.6, '1', true],
            ['Apartament biznesowy', 'VIP', 10, 38, 3.0, '2', true]
        ]
    },

    {
        key: 'unit06',
        login: 'panorama',
        name: 'Hotel Panorama Resort ****',
        city: 'Wisła',
        type: 'hotel',

        rooms: [
            ['Sala Beskidzka', 'Bankietowa', 180, 290, 5.5, '0', true],
            ['Sala Panorama', 'Konferencyjna', 100, 175, 4.4, '1', true],
            ['Sala Leśna', 'Konferencyjna', 35, 75, 3.3, '1', true],
            ['Sala Widokowa', 'Warsztatowa', 24, 68, 3.2, '2', true],
            ['Business Lounge', 'VIP', 14, 48, 3.1, '2', true]
        ]
    },

    {
        key: 'unit07',
        login: 'silvercore',
        name: 'SilverCore Technologies Sp. z o.o.',
        city: 'Wrocław',
        type: 'firma',

        rooms: [
            ['Innovation Lab', 'Laboratorium', 22, 75, 3.4, '1', false],
            ['Sala zarządu Platinum', 'Zarządu', 16, 56, 3.3, '4', false],
            ['Development Room', 'Warsztatowa', 30, 90, 3.2, '2', false],
            ['Sala prezentacyjna', 'Konferencyjna', 55, 110, 3.8, '0', true],
            ['Focus Room', 'Spotkań', 6, 20, 2.8, '3', false]
        ]
    },

    {
        key: 'unit08',
        login: 'nexora',
        name: 'Nexora Software Solutions Sp. z o.o.',
        city: 'Kraków',
        type: 'firma',

        rooms: [
            ['Sprint Room', 'Spotkań', 10, 32, 3.0, '1', false],
            ['Engineering Lab', 'Laboratorium', 24, 80, 3.2, '2', false],
            ['Client Experience Room', 'Konferencyjna', 28, 75, 3.5, '0', true],
            ['Boardroom', 'Zarządu', 12, 45, 3.2, '3', false]
        ]
    },

    {
        key: 'unit09',
        login: 'vektor',
        name: 'Vektor Automotive Polska Sp. z o.o.',
        city: 'Katowice',
        type: 'przemysł',

        rooms: [
            ['Sala szkoleniowa produkcji', 'Szkoleniowa', 40, 110, 3.8, '0', false],
            ['Laboratorium kontroli jakości', 'Laboratorium', 16, 85, 4.2, '0', false],
            ['Sala inżynierska', 'Warsztatowa', 24, 78, 3.4, '1', false],
            ['Sala konferencyjna dyrekcji', 'Zarządu', 18, 64, 3.5, '2', false]
        ]
    },

    {
        key: 'unit10',
        login: 'nordline',
        name: 'Nordline Logistics S.A.',
        city: 'Poznań',
        type: 'logistyka',

        rooms: [
            ['Centrum odpraw', 'Szkoleniowa', 45, 105, 3.6, '0', false],
            ['Sala operacyjna', 'Konferencyjna', 20, 62, 3.2, '1', false],
            ['Sala spotkań kontrahentów', 'Spotkań', 12, 38, 3.0, '1', true]
        ]
    },

    {
        key: 'unit11',
        login: 'optima',
        name: 'Optima Finance Group S.A.',
        city: 'Warszawa',
        type: 'finanse',

        rooms: [
            ['Sala zarządu Executive', 'Zarządu', 22, 85, 3.8, '8', false],
            ['Sala szkoleniowa Capital', 'Szkoleniowa', 40, 95, 3.4, '6', false],
            ['Sala spotkań inwestorskich', 'Konferencyjna', 30, 82, 3.5, '7', true],
            ['Private Meeting Room', 'VIP', 8, 30, 3.0, '8', false]
        ]
    },

    {
        key: 'unit12',
        login: 'royal',
        name: 'Centrum Konferencyjne Royal Expo',
        city: 'Łódź',
        type: 'centrum',

        rooms: [
            ['Hala Expo A', 'Targowa', 800, 1400, 12.0, '0', true],
            ['Hala Expo B', 'Targowa', 450, 820, 9.5, '0', true],
            ['Audytorium Royal', 'Aula', 300, 410, 7.0, '1', true],
            ['Sala prasowa', 'Konferencyjna', 60, 120, 4.0, '1', true],
            ['Sala warsztatowa', 'Warsztatowa', 35, 85, 3.5, '2', true],
            ['VIP Business Club', 'VIP', 20, 80, 3.8, '2', true]
        ]
    },

    {
        key: 'unit13',
        login: 'harmonia',
        name: 'Centrum Kultury Harmonia',
        city: 'Rzeszów',
        type: 'kultura',

        rooms: [
            ['Sala widowiskowa Harmonia', 'Widowiskowa', 420, 620, 9.0, '0', true],
            ['Sala kameralna', 'Widowiskowa', 80, 150, 4.8, '0', true],
            ['Pracownia artystyczna', 'Warsztatowa', 25, 82, 3.5, '1', true],
            ['Sala prób muzycznych', 'Muzyczna', 18, 65, 3.8, '1', true]
        ]
    },

    {
        key: 'unit14',
        login: 'medivita',
        name: 'Medivita Centrum Medyczne',
        city: 'Lublin',
        type: 'medycyna',

        rooms: [
            ['Sala szkoleń medycznych', 'Szkoleniowa', 35, 90, 3.4, '1', false],
            ['Sala symulacji klinicznej', 'Symulacyjna', 16, 70, 3.5, '2', false],
            ['Sala konferencyjna lekarzy', 'Konferencyjna', 20, 58, 3.2, '2', false]
        ]
    },

    {
        key: 'unit15',
        login: 'int',
        name: 'Instytut Nowoczesnych Technologii',
        city: 'Gliwice',
        type: 'instytut',

        rooms: [
            ['Laboratorium robotyki', 'Laboratorium', 20, 120, 4.8, '0', false],
            ['Laboratorium sztucznej inteligencji', 'Laboratorium', 24, 95, 3.5, '1', false],
            ['Sala badań i rozwoju', 'Warsztatowa', 18, 65, 3.3, '1', false],
            ['Audytorium Naukowe', 'Aula', 150, 230, 5.5, '0', true],
            ['Sala rady naukowej', 'Zarządu', 16, 60, 3.2, '2', false]
        ]
    }
];
// ==========================================
// WYPOSAŻENIE DOPASOWANE DO SAL
// ==========================================

function getEquipment(type, capacity) {

    const equipment = [
        ['Router Wi-Fi', 1, false],
        ['Laptop prezentacyjny', 1, true]
    ];

    const largeRooms = [
        'Aula',
        'Bankietowa',
        'Targowa',
        'Widowiskowa'
    ];

    if (largeRooms.includes(type)) {

        equipment.push(
            ['Projektor laserowy 4K', 2, false],
            ['Ekran projekcyjny', 2, false],
            ['Mikrofon bezprzewodowy', 6, true],
            ['Kolumna nagłośnieniowa', 8, false],
            ['Mikser cyfrowy', 1, true],
            ['Reflektor sceniczny LED', 12, false],
            ['Kamera 4K', 2, true],
            ['Mównica', 1, false],
            ['Monitor podglądowy', 2, false]
        );

    } else if (type === 'Laboratorium') {

        equipment.push(
            ['Komputer stanowiskowy', capacity, false],
            ['Monitor 27 cali', capacity, false],
            ['Projektor multimedialny', 1, false],
            ['Switch sieciowy', 2, false],
            ['Tablica interaktywna', 1, false],
            ['Zasilacz UPS', 2, false]
        );

    } else if (type === 'Symulacyjna') {

        equipment.push(
            ['Fantomy szkoleniowe', 4, true],
            ['Monitor szkoleniowy', 2, false],
            ['Komputer instruktora', 1, false],
            ['Projektor multimedialny', 1, false],
            ['Kamera rejestrująca', 2, false]
        );

    } else if (type === 'Muzyczna') {

        equipment.push(
            ['Mikrofon studyjny', 6, true],
            ['Mikser audio', 1, false],
            ['Monitor studyjny', 4, false],
            ['Wzmacniacz', 3, true],
            ['Keyboard', 1, true]
        );

    } else if (
        type === 'Wykładowa' ||
        type === 'Szkoleniowa' ||
        type === 'Warsztatowa'
    ) {

        equipment.push(
            ['Projektor multimedialny', 1, false],
            ['Tablica interaktywna', 1, false],
            ['Flipchart', 2, true],
            ['Mikrofon bezprzewodowy', 2, true],
            ['System nagłośnienia', 1, false]
        );

    } else {

        equipment.push(
            ['Telewizor 4K 75 cali', 1, false],
            ['Kamera wideokonferencyjna', 1, false],
            ['System konferencyjny audio', 1, false],
            ['Panel prezentacji bezprzewodowej', 1, false],
            ['Flipchart', 1, true]
        );
    }

    return equipment;
}

// ==========================================
// UDOGODNIENIA
// ==========================================

function getAmenities(type) {

    const amenities = [
        'Wi-Fi',
        'Klimatyzacja',
        'Wentylacja'
    ];

    if (
        ['Aula', 'Targowa', 'Bankietowa', 'Widowiskowa']
            .includes(type)
    ) {
        amenities.push(
            'Scena',
            'Backstage',
            'Nagłośnienie',
            'Dostęp bez barier',
            'Oświetlenie sceniczne'
        );
    }

    if (type === 'Laboratorium') {
        amenities.push(
            'Stanowiska komputerowe',
            'Sieć przewodowa',
            'Zasilanie awaryjne'
        );
    }

    if (
        ['Konferencyjna', 'VIP', 'Zarządu']
            .includes(type)
    ) {
        amenities.push(
            'Wideokonferencje',
            'Zaciemnienie',
            'Prezentacja bezprzewodowa'
        );
    }

    if (type === 'Muzyczna') {
        amenities.push(
            'Izolacja akustyczna',
            'Nagłośnienie studyjne'
        );
    }

    return amenities.join(', ');
}

// ==========================================
// USŁUGI DODATKOWE
// ==========================================

function getServices(type) {

    const services = [
        ['Przerwa kawowa / osoba', 30],
        ['Obsługa techniczna / godzina', 120],
        ['Przygotowanie sali', 100]
    ];

    if (type === 'hotel') {

        services.push(
            ['Śniadanie biznesowe / osoba', 65],
            ['Lunch konferencyjny / osoba', 95],
            ['Kolacja bankietowa / osoba', 180],
            ['Catering premium / osoba', 220],
            ['Dekoracja sali', 600],
            ['Obsługa kelnerska', 450],
            ['Backstage', 350]
        );

    } else if (
        type === 'centrum' ||
        type === 'kultura'
    ) {

        services.push(
            ['Obsługa sceny', 450],
            ['Realizacja transmisji online', 800],
            ['Oświetlenie sceniczne', 500],
            ['Backstage', 300],
            ['Catering / osoba', 90]
        );

    } else if (type === 'uczelnia') {

        services.push(
            ['Konfiguracja laboratorium', 150],
            ['Nagranie wykładu', 200],
            ['Catering konferencyjny / osoba', 55]
        );

    } else {

        services.push(
            ['Lunch biznesowy / osoba', 75],
            ['Konfiguracja wideokonferencji', 100],
            ['Materiały szkoleniowe / osoba', 25]
        );
    }

    return services;
}

// ==========================================
// GENEROWANIE UŻYTKOWNIKÓW
// ==========================================

const credentials = [];

async function createUser(
    db,
    email,
    name,
    role,
    facilityId,
    password
) {

    const hash = await bcrypt.hash(password, 12);

    const result = await db.query(
        `
        INSERT INTO users (
            email,
            password_hash,
            name,
            role,
            facility_id
        )
        VALUES ($1, $2, $3, $4, $5)

        ON CONFLICT (email)
        DO UPDATE SET
            password_hash = EXCLUDED.password_hash

        WHERE users.role = EXCLUDED.role
        AND users.facility_id IS NOT DISTINCT
            FROM EXCLUDED.facility_id

        RETURNING id
        `,
        [
            email,
            hash,
            name,
            role,
            facilityId
        ]
    );

    if (!result.rowCount) {
        throw new Error(
            'Konflikt użytkownika: ' + email
        );
    }

    credentials.push(
        `Login: ${email}`,
        `Hasło: ${password}`,
        ''
    );

    console.log('Konto: ' + email);
}

async function createFacilityAccounts(
    db,
    facility,
    facilityId
) {

    credentials.push(
        '========================================',
        facility.name.toUpperCase(),
        facility.city,
        '========================================',
        ''
    );

    await createUser(
        db,
        `kierownik.${facility.login}@ekonferent.test`,
        'Kierownik - ' + facility.name,
        'manager',
        facilityId,
        passwords.manager
    );

    await createUser(
        db,
        `pracownik1.${facility.login}@ekonferent.test`,
        'Pracownik 1 - ' + facility.name,
        'employee',
        facilityId,
        passwords.employee
    );

    await createUser(
        db,
        `pracownik2.${facility.login}@ekonferent.test`,
        'Pracownik 2 - ' + facility.name,
        'employee',
        facilityId,
        passwords.employee
    );
}

// ==========================================
// DODAWANIE PLACÓWEK
// ==========================================

async function createFacility(db, facility) {

    const result = await db.query(
        `
        INSERT INTO facilities (
            name,
            address,
            demo_key
        )
        VALUES ($1, $2, $3)

        ON CONFLICT (demo_key)
        DO UPDATE SET
            name = EXCLUDED.name,
            address = EXCLUDED.address

        RETURNING id
        `,
        [
            facility.name,
            facility.city + ' - placówka demonstracyjna',
            facility.key
        ]
    );

    const facilityId = result.rows[0].id;

    console.log('');
    console.log('PLACÓWKA: ' + facility.name);

    for (const spec of facility.rooms) {

        const [
            name,
            type,
            capacity,
            area,
            height,
            floor,
            isPublic
        ] = spec;

        const amenities = getAmenities(type);

        const description =
            `${type}. Pomieszczenie o powierzchni ` +
            `${area} m² i wysokości ${height} m. ` +
            `Maksymalna liczba uczestników: ${capacity}. ` +
            `Dane demonstracyjne.`;

        const roomResult = await db.query(
            `
            INSERT INTO rooms (
                facility_id,
                name,
                room_type,
                capacity,
                area_m2,
                ceiling_m,
                floor_label,
                amenities,
                description,
                public
            )
            VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, $9, $10
            )

            ON CONFLICT (facility_id, name)
            DO NOTHING
            `,
            [
                facilityId,
                name,
                type,
                capacity,
                area,
                height,
                floor,
                amenities,
                description,
                isPublic
            ]
        );

        const { rows } = await db.query(
            `
            SELECT id FROM rooms
            WHERE facility_id = $1
            AND name = $2
            `,
            [facilityId, name]
        );

        const roomId = rows[0].id;

        console.log('  Sala: ' + name);

        const equipment = getEquipment(
            type,
            capacity
        );

        for (let e = 0; e < equipment.length; e++) {

            const [
                equipmentName,
                quantity,
                mobile
            ] = equipment[e];

            for (let i = 1; i <= quantity; i++) {

                const inventoryNumber =
                    `${facility.login.toUpperCase()}` +
                    `-${roomId}-${e + 1}-${i}`;

                let status = 'available';

                // Przykładowe usterki do testów.

                if ((roomId + e + i) % 37 === 0) {
                    status = 'service';
                } else if (
                    (roomId + e + i) % 53 === 0
                ) {
                    status = 'broken';
                }

                await db.query(
                    `
                    INSERT INTO equipment (
                        room_id,
                        name,
                        inventory_no,
                        mobile,
                        status
                    )
                    VALUES ($1, $2, $3, $4, $5)

                    ON CONFLICT (inventory_no)
                    DO NOTHING
                    `,
                    [
                        roomId,
                        equipmentName,
                        inventoryNumber,
                        mobile,
                        status
                    ]
                );
            }
        }
    }

    // Dodawanie usług placówki.

    for (const service of getServices(facility.type)) {

        const [name, price] = service;

        await db.query(
            `
            INSERT INTO services (
                facility_id,
                name,
                price
            )

            SELECT $1, $2, $3

            WHERE NOT EXISTS (
                SELECT 1
                FROM services
                WHERE facility_id = $1
                AND name = $2
            )
            `,
            [
                facilityId,
                name,
                price
            ]
        );
    }

    await createFacilityAccounts(
        db,
        facility,
        facilityId
    );
}

// ==========================================
// GŁÓWNA FUNKCJA
// ==========================================

async function main() {

    const db = await pool.connect();

    try {

        await db.query('BEGIN');

        await db.query(
            'SELECT pg_advisory_xact_lock(827341)'
        );

        credentials.push(
            'E-KONFERENT - KONTA TESTOWE',
            'Dane wyłącznie do testów lokalnych.',
            ''
        );

        for (const facility of facilities) {

            await createFacility(
                db,
                facility
            );
        }

        // Konta dla trzech poprzednich placówek.

        const previousFacilities = [
            {
                key: 'horizon',
                login: 'horizon',
                name: 'Akademia Horizon',
                city: 'Nowy Targ'
            },
            {
                key: 'vertex',
                login: 'vertex',
                name: 'Vertex Business Center',
                city: 'Kraków'
            },
            {
                key: 'alpine',
                login: 'alpine',
                name: 'Alpine Conference Hotel',
                city: 'Zakopane'
            }
        ];

        for (const facility of previousFacilities) {

            const { rows } = await db.query(
                `
                SELECT id FROM facilities
                WHERE demo_key = $1
                `,
                [facility.key]
            );

            if (rows.length > 0) {

                await createFacilityAccounts(
                    db,
                    facility,
                    rows[0].id
                );
            }
        }

        credentials.push(
            '========================================',
            'OUTSIDERZY',
            '========================================',
            ''
        );

        for (let i = 1; i <= 3; i++) {

            await createUser(
                db,
                `gosc${i}@ekonferent.test`,
                `Klient zewnętrzny ${i}`,
                'outsider',
                null,
                passwords.outsider
            );
        }

        await db.query('COMMIT');

    } catch (error) {

        await db.query('ROLLBACK');

        throw error;

    } finally {

        db.release();
    }

    // Automatyczne zapisanie loginów i haseł.

    await writeFile(
        new URL(
            './konta-testowe.txt',
            import.meta.url
        ),
        credentials.join('\n'),
        {
            encoding: 'utf8',
            mode: 0o600
        }
    );

    console.log('');
    console.log('================================');
    console.log('GENEROWANIE ZAKOŃCZONE');
    console.log('================================');
    console.log('Utworzono dane demonstracyjne.');
    console.log('Loginy zapisano w konta-testowe.txt');
}

try {

    await main();

} catch (error) {

    console.error(
        'Błąd generowania:',
        error.message
    );

    process.exitCode = 1;

} finally {

    await pool.end();
}