package com.traininglogbook.training_logbook;

import jakarta.annotation.PostConstruct;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.stereotype.Service;

// Seeds the 5 starter athlete accounts (password: run123) and sample runs into H2 once if empty
@Service
public class TeamDataInitializer {

    public static final String SHARED_TEAM_GOAL = "Win Conference Championship";
    public static final String DEFAULT_STARTER_PASSWORD = "run123";

    private final AthleteAccountRepository athleteAccountRepository;
    private final RunEntryRepository runEntryRepository;

    public TeamDataInitializer(
            AthleteAccountRepository athleteAccountRepository,
            RunEntryRepository runEntryRepository) {
        this.athleteAccountRepository = athleteAccountRepository;
        this.runEntryRepository = runEntryRepository;
    }

    @PostConstruct
    public synchronized void ensureStarterData() {
        if (athleteAccountRepository.count() == 0) {
            LocalDateTime now = LocalDateTime.now();

            AthleteAccount carter = new AthleteAccount(
                    "Carter",
                    DEFAULT_STARTER_PASSWORD,
                    "Varsity XC • 5K / 8K",
                    "Contribute to the team and work on keeping mileage high and consistent",
                    55.0);
            carter.setUpdatedAt(now.minusMinutes(18));

            AthleteAccount lanse = new AthleteAccount(
                    "Lanse",
                    DEFAULT_STARTER_PASSWORD,
                    "Varsity XC • 5K / 10K",
                    "Break 15:45 in the 5K and stay consistent at 60+ miles/week",
                    60.0);
            lanse.setUpdatedAt(now.minusMinutes(42));

            AthleteAccount marcus = new AthleteAccount(
                    "Marcus",
                    DEFAULT_STARTER_PASSWORD,
                    "Varsity XC • 8K / 10K",
                    "Lead the scoring pack and average 62 miles/week through conference",
                    62.0);
            marcus.setUpdatedAt(now.minusHours(3));

            AthleteAccount julian = new AthleteAccount(
                    "Julian",
                    DEFAULT_STARTER_PASSWORD,
                    "Mid-Distance • 1500m / 5K",
                    "Build aerobic strength to 48 miles/week while keeping turnover sharp",
                    48.0);
            julian.setUpdatedAt(now.minusHours(19));

            AthleteAccount david = new AthleteAccount(
                    "David",
                    DEFAULT_STARTER_PASSWORD,
                    "Varsity XC • 5K / Steeple",
                    "Hit 52 miles/week injury-free and qualify for regional finals",
                    52.0);
            david.setUpdatedAt(now.minusDays(2));

            athleteAccountRepository.saveAll(List.of(carter, lanse, marcus, julian, david));
        }

        seedStarterRunsIfMissing();
    }

    private void seedStarterRunsIfMissing() {
        LocalDateTime now = LocalDateTime.now();

        if (runEntryRepository.findByAthleteName("Carter").isEmpty()) {
            runEntryRepository.saveAll(List.of(
                    makeRun("Carter", "2026-11-30", "Run 1", 8.14, "6:45", "54:56", "Normal Run", "Nike Vomero",
                            "Solid Week 1 opener on the river trail with the squad.",
                            "Calves felt a tiny bit tight in mile 1, loosened up after strides.", now.minusDays(10)),
                    makeRun("Carter", "2026-12-01", "Run 1", 12.00, "6:40", "1:20:00", "Long Run", "Nike Vomero",
                            "Strong 12-miler, locked into rhythm on the back half.", null, now.minusDays(9)),
                    makeRun("Carter", "2026-12-02", "Run 1", 9.33, "6:50", "1:03:52", "Normal Run", "Adidas Adistar",
                            "Steady aerobic miles with the group.", null, now.minusDays(8)),
                    makeRun("Carter", "2026-12-03", "Run 1", 7.00, "6:42", "46:54", "Normal Run", "Adidas Adistar",
                            null, "Focused on cadence and relaxed shoulders.", now.minusDays(7)),
                    makeRun("Carter", "2026-12-04", "Run 1", 7.84, "6:38", "52:00", "Normal Run", "Nike Vomero",
                            "Smooth Friday miles before Saturday workout.", null, now.minusDays(6)),
                    makeRun("Carter", "2026-12-05", "Run 1", 11.51, "6:44", "1:17:30", "Workout", "Adidas Adistar",
                            "Closed the final reps strong with the varsity pack!",
                            "Energy felt great — keep fueling the night before.", now.minusDays(5)),
                    makeRun("Carter", "2026-12-07", "Run 1", 8.25, "6:48", "56:06", "Normal Run", "Nike Vomero",
                            "Week 2 opener, legs felt fresh after Sunday off.", null, now.minusDays(3)),
                    makeRun("Carter", "2026-12-08", "Run 1", 10.50, "6:22", "1:06:51", "Workout", "Adidas Adistar",
                            "Strong indoor threshold session with the top group.",
                            "Hit every split right on target.", now.minusDays(2)),
                    makeRun("Carter", "2026-12-09", "Run 1", 7.00, "7:05", "49:35", "Recovery", "Nike Vomero",
                            "Easy recovery flush around campus.", null, now.minusMinutes(18))
            ));
        }

        if (runEntryRepository.findByAthleteName("Lanse").isEmpty()) {
            runEntryRepository.saveAll(List.of(
                    makeRun("Lanse", "2026-11-30", "Run 1", 8.5, "6:35", "55:58", "Normal Run", "Adidas Adistar",
                            "Crisp morning miles, felt super smooth.", "Resting HR 47 bpm — great recovery.", now.minusDays(10)),
                    makeRun("Lanse", "2026-12-01", "Run 1", 10.0, "6:12", "1:02:00", "Workout", "Nike Vaporfly 3",
                            "5x1K threshold reps on grass with Marcus!", "Felt controlled through rep 5.", now.minusDays(9)),
                    makeRun("Lanse", "2026-12-02", "Run 1", 7.0, "6:52", "48:04", "Recovery", "Nike Vomero",
                            "Easy shakeout loop.", null, now.minusDays(8)),
                    makeRun("Lanse", "2026-12-03", "Run 1", 9.0, "6:40", "1:00:00", "Normal Run", "Adidas Adistar",
                            "Rolling hills out by the lake.", "Hydrate better before afternoon sessions.", now.minusDays(7)),
                    makeRun("Lanse", "2026-12-04", "Run 1", 8.0, "6:28", "51:44", "Tempo", "Adidas Adistar",
                            "4-mile progression finish felt dialed in.", null, now.minusDays(6)),
                    makeRun("Lanse", "2026-12-05", "Run 1", 13.5, "6:38", "1:29:33", "Long Run", "Nike Vomero",
                            "Best long run of the block! Closed the last 2 miles fast.", "Gel at mile 7 worked great.", now.minusDays(5)),
                    makeRun("Lanse", "2026-12-07", "Run 1", 11.0, "6:18", "1:09:18", "Workout", "Nike Vaporfly 3",
                            "Week 2 cruise intervals on the track.", "Left hamstring felt 100% solid.", now.minusDays(3)),
                    makeRun("Lanse", "2026-12-09", "Run 1", 14.0, "6:42", "1:33:48", "Long Run", "Adidas Adistar",
                            "14 miles steady with the varsity group.", null, now.minusMinutes(42))
            ));
        }

        if (runEntryRepository.findByAthleteName("Marcus").isEmpty()) {
            runEntryRepository.saveAll(List.of(
                    makeRun("Marcus", "2026-11-30", "Run 1", 9.0, "6:30", "58:30", "Normal Run", "Nike Vomero",
                            "Kicking off Week 1 with the lead pack.", "Arch felt slightly sore, rolled it out.", now.minusDays(10)),
                    makeRun("Marcus", "2026-12-01", "Run 1", 11.5, "6:08", "1:10:32", "Workout", "Nike Vaporfly 3",
                            "6x1 mile repeats @ threshold — team energy was awesome.", "Hit 5:14 avg across all 6.", now.minusDays(9)),
                    makeRun("Marcus", "2026-12-02", "Run 1", 7.5, "6:55", "51:53", "Recovery", "Nike Vomero",
                            null, "Kept effort super easy, 8.5h sleep.", now.minusDays(8)),
                    makeRun("Marcus", "2026-12-03", "Run 1", 9.5, "6:36", "1:02:42", "Normal Run", "Adidas Adistar",
                            "Windy midweek aerobic run.", null, now.minusDays(7)),
                    makeRun("Marcus", "2026-12-04", "Run 1", 8.0, "6:25", "51:20", "Tempo", "Adidas Adistar",
                            "Fartlek 10x1 min on / 1 min off.", "Felt sharp on the pickups.", now.minusDays(6)),
                    makeRun("Marcus", "2026-12-05", "Run 1", 14.5, "6:34", "1:35:13", "Long Run", "Nike Vomero",
                            "Negative split the back half on the dirt trails.", "Zero arch pain with new insoles.", now.minusDays(5)),
                    makeRun("Marcus", "2026-12-08", "Run 1", 10.5, "6:15", "1:05:38", "Workout", "Nike Vaporfly 3",
                            "Week 2 tempo 5 miles @ 5:22 pace.", "Need extra electrolytes on indoor track days.", now.minusHours(3))
            ));
        }

        if (runEntryRepository.findByAthleteName("Julian").isEmpty()) {
            runEntryRepository.saveAll(List.of(
                    makeRun("Julian", "2026-11-30", "Run 1", 6.5, "6:48", "44:12", "Normal Run", "Adidas Adistar",
                            "Easy opener + core circuit.", null, now.minusDays(10)),
                    makeRun("Julian", "2026-12-01", "Run 1", 8.5, "6:20", "53:50", "Workout", "Nike Vaporfly 3",
                            "8x400m @ 1500m rhythm — snappy turnover!", "Hit 64s smoothly without straining.", now.minusDays(9)),
                    makeRun("Julian", "2026-12-02", "Run 1", 6.0, "7:02", "42:12", "Recovery", "Nike Vomero",
                            "Soft grass recovery miles.", "Shins felt completely fine.", now.minusDays(8)),
                    makeRun("Julian", "2026-12-03", "Run 1", 7.5, "6:45", "50:38", "Normal Run", "Adidas Adistar",
                            "Smooth aerobic miles + 6 strides.", null, now.minusDays(7)),
                    makeRun("Julian", "2026-12-04", "Run 1", 6.5, "6:32", "42:28", "Tempo", "Adidas Adistar",
                            "20-minute threshold cruise on bike path.", null, now.minusDays(6)),
                    makeRun("Julian", "2026-12-05", "Run 1", 10.5, "6:50", "1:11:45", "Long Run", "Nike Vomero",
                            "First 10+ miler of indoor block, felt strong!", "Eat breakfast 90 mins before long runs.", now.minusDays(5)),
                    makeRun("Julian", "2026-12-09", "Run 1", 9.0, "6:24", "57:36", "Workout", "Nike Vaporfly 3",
                            "Week 2 ladder 1200-800-400-800-1200.", "Closed the final 1200 hard.", now.minusHours(19))
            ));
        }

        if (runEntryRepository.findByAthleteName("David").isEmpty()) {
            runEntryRepository.saveAll(List.of(
                    makeRun("David", "2026-11-30", "Run 1", 7.0, "6:46", "47:22", "Normal Run", "Nike Vomero",
                            "Easy miles + hurdle mobility drills.", "Hip flexors felt much looser after drills.", now.minusDays(10)),
                    makeRun("David", "2026-12-01", "Run 1", 9.0, "6:18", "56:42", "Workout", "Nike Vaporfly 3",
                            "6x800m with rhythm work.", null, now.minusDays(9)),
                    makeRun("David", "2026-12-02", "Run 1", 6.0, "7:00", "42:00", "Recovery", "Nike Vomero",
                            "Easy recovery jog with Julian.", null, now.minusDays(8)),
                    makeRun("David", "2026-12-03", "Run 1", 8.0, "6:44", "53:52", "Normal Run", "Adidas Adistar",
                            "Rolling park trails.", "Focus on relaxing shoulders on uphills.", now.minusDays(7)),
                    makeRun("David", "2026-12-04", "Run 1", 7.0, "6:30", "45:30", "Tempo", "Adidas Adistar",
                            "3-mile tempo + 4x150m strides.", null, now.minusDays(6)),
                    makeRun("David", "2026-12-05", "Run 1", 11.5, "6:45", "1:17:38", "Long Run", "Nike Vomero",
                            "11.5 miles with the team, awesome vibes.", "Ice bath after helped recovery.", now.minusDays(5)),
                    makeRun("David", "2026-12-08", "Run 1", 8.5, "6:38", "56:23", "Normal Run", "Adidas Adistar",
                            "Week 2 midweek aerobic miles — legs feeling fresh.", "Check iron & sleep this week.", now.minusDays(2))
            ));
        }
    }

    private RunEntry makeRun(
            String athleteName,
            String dateIso,
            String slot,
            double mileage,
            String pace,
            String totalTime,
            String workoutType,
            String shoe,
            String publicComment,
            String privateComment,
            LocalDateTime updatedAt) {
        RunEntry entry = new RunEntry(
                athleteName,
                LocalDate.parse(dateIso),
                slot,
                mileage,
                pace,
                totalTime,
                workoutType,
                shoe,
                null);
        entry.setPublicComment(publicComment);
        entry.setPrivateComment(privateComment);
        entry.setUpdatedAt(updatedAt);
        return entry;
    }
}
