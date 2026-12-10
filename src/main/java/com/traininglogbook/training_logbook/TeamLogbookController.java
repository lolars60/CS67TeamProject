package com.traininglogbook.training_logbook;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// REST controller powering the Team Logbook view with 5 athletes, weekly distributions, and public/private comments
@RestController
@RequestMapping("/api/team-logbook")
public class TeamLogbookController {

    private static final String SHARED_TEAM_GOAL = "Win Conference Championship";
    private static final LocalDate SEASON_WEEK1_START = LocalDate.of(2026, 11, 30);
    private static final int TOTAL_WEEKS = 14;

    private record AthleteProfile(
            String name,
            String eventGroup,
            String personalGoal,
            double weeklyGoal) {
    }

    private static final List<AthleteProfile> ROSTER = List.of(
            new AthleteProfile(
                    "Carter",
                    "Varsity XC • 5K / 8K",
                    "Contribute to the team and work on keeping mileage high and consistent",
                    55.0),
            new AthleteProfile(
                    "Lanse",
                    "Varsity XC • 5K / 10K",
                    "Break 15:45 in the 5K and stay consistent at 60+ miles/week",
                    60.0),
            new AthleteProfile(
                    "Marcus",
                    "Varsity XC • 8K / 10K",
                    "Lead the scoring pack and average 62 miles/week through conference",
                    62.0),
            new AthleteProfile(
                    "Julian",
                    "Mid-Distance • 1500m / 5K",
                    "Build aerobic strength to 48 miles/week while keeping turnover sharp",
                    48.0),
            new AthleteProfile(
                    "David",
                    "Varsity XC • 5K / Steeple",
                    "Hit 52 miles/week injury-free and qualify for regional finals",
                    52.0));

    private final RunEntryRepository runEntryRepository;
    private final TrainingLogService trainingLogService;
    private final WeeklyGoalRepository weeklyGoalRepository;

    public TeamLogbookController(
            RunEntryRepository runEntryRepository,
            TrainingLogService trainingLogService,
            WeeklyGoalRepository weeklyGoalRepository) {
        this.runEntryRepository = runEntryRepository;
        this.trainingLogService = trainingLogService;
        this.weeklyGoalRepository = weeklyGoalRepository;
    }

    @GetMapping
    public Map<String, Object> getTeamLogbook(
            @RequestParam(defaultValue = "Carter") String viewer,
            @RequestParam(defaultValue = "recentlyUpdated") String sort) {

        ensureTeamSeedData();

        List<Map<String, Object>> athleteCards = new ArrayList<>();
        int currentWeek = getCurrentSeasonWeek();

        for (AthleteProfile profile : ROSTER) {
            boolean isViewer = profile.name().equalsIgnoreCase(viewer);
            List<RunEntry> allRuns = runEntryRepository.findByAthleteName(profile.name());
            Map<Integer, Double> savedGoals = new LinkedHashMap<>();
            weeklyGoalRepository.findByAthleteName(profile.name()).forEach(goal ->
                    savedGoals.put(goal.getWeekNumber(), goal.getMileageGoal()));

            double cumulativeMileage = trainingLogService.roundTwoDecimals(
                    allRuns.stream()
                            .mapToDouble(r -> r.getMileage() != null ? r.getMileage() : 0.0)
                            .sum());

            LocalDateTime lastUpdated = allRuns.stream()
                    .map(r -> r.getUpdatedAt() != null
                            ? r.getUpdatedAt()
                            : (r.getRunDate() != null ? r.getRunDate().atTime(17, 0) : LocalDateTime.MIN))
                    .max(Comparator.naturalOrder())
                    .orElse(LocalDateTime.now().minusDays(7));

            List<Map<String, Object>> weeksData = new ArrayList<>();
            double currentWeekTotal = 0.0;

            for (int w = 1; w <= TOTAL_WEEKS; w++) {
                LocalDate wStart = SEASON_WEEK1_START.plusWeeks(w - 1L);
                LocalDate wEnd = wStart.plusDays(6);
                double weekGoal = savedGoals.getOrDefault(w, profile.weeklyGoal());

                WeeklySummary summary = trainingLogService.calculateWeeklySummary(
                        profile.name(), wStart, wEnd, weekGoal);

                if (w == currentWeek) {
                    currentWeekTotal = summary.getTotalMileage();
                }

                List<RunEntry> weekRuns = allRuns.stream()
                        .filter(r -> r.getRunDate() != null
                                && !r.getRunDate().isBefore(wStart)
                                && !r.getRunDate().isAfter(wEnd))
                        .sorted(Comparator.comparing(RunEntry::getRunDate)
                                .thenComparing(RunEntry::getSessionSlot, Comparator.nullsLast(Comparator.naturalOrder())))
                        .toList();

                List<Map<String, Object>> sanitizedRuns = new ArrayList<>();
                for (RunEntry run : weekRuns) {
                    Map<String, Object> runDto = new LinkedHashMap<>();
                    runDto.put("id", run.getId());
                    runDto.put("runDate", run.getRunDate() != null ? run.getRunDate().toString() : null);
                    runDto.put("sessionSlot", run.getSessionSlot());
                    runDto.put("mileage", run.getMileage());
                    runDto.put("pace", run.getPace());
                    runDto.put("totalTime", run.getTotalTime());
                    runDto.put("workoutType", run.getWorkoutType());
                    runDto.put("shoe", run.getShoe());
                    runDto.put("publicComment", normalizeText(run.getPublicComment()));
                    // Enforce privacy server-side: private comments are ONLY returned to the owning athlete
                    runDto.put("privateComment", isViewer ? normalizeText(run.getPrivateComment()) : null);
                    runDto.put("hasPrivateComment", normalizeText(run.getPrivateComment()) != null);
                    sanitizedRuns.add(runDto);
                }

                Map<String, Object> weekDto = new LinkedHashMap<>();
                weekDto.put("weekNumber", w);
                weekDto.put("startDate", wStart.toString());
                weekDto.put("endDate", wEnd.toString());
                weekDto.put("totalMileage", summary.getTotalMileage());
                weekDto.put("weeklyGoal", weekGoal);
                weekDto.put("averagePace", summary.getAveragePace());
                weekDto.put("dailyTotals", summary.getDailyTotals());
                weekDto.put("runs", sanitizedRuns);
                weeksData.add(weekDto);
            }

            Map<String, Object> card = new LinkedHashMap<>();
            card.put("name", profile.name());
            card.put("eventGroup", profile.eventGroup());
            card.put("personalGoal", profile.personalGoal());
            card.put("teamGoal", SHARED_TEAM_GOAL);
            card.put("weeklyGoal", profile.weeklyGoal());
            card.put("cumulativeMileage", cumulativeMileage);
            card.put("weeklyMileage", currentWeekTotal);
            card.put("lastUpdated", lastUpdated.toString());
            card.put("isCurrentViewer", isViewer);
            card.put("weeks", weeksData);
            athleteCards.add(card);
        }

        switch (sort == null ? "recentlyUpdated" : sort) {
            case "cumulativeMileage" -> athleteCards.sort(
                    Comparator.comparingDouble((Map<String, Object> a) -> (Double) a.get("cumulativeMileage"))
                            .reversed());
            case "weeklyMileage" -> athleteCards.sort(
                    Comparator.comparingDouble((Map<String, Object> a) -> (Double) a.get("weeklyMileage"))
                            .reversed());
            case "name" -> athleteCards.sort(
                    Comparator.comparing((Map<String, Object> a) -> (String) a.get("name")));
            default -> athleteCards.sort(
                    Comparator.comparing((Map<String, Object> a) -> LocalDateTime.parse((String) a.get("lastUpdated")))
                            .reversed());
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("teamGoal", SHARED_TEAM_GOAL);
        response.put("viewer", viewer);
        response.put("sort", sort);
        response.put("currentDate", LocalDate.now().toString());
        response.put("currentWeek", currentWeek);
        response.put("athletes", athleteCards);
        return response;
    }

    private int getCurrentSeasonWeek() {
        long weekNumber = ChronoUnit.WEEKS.between(SEASON_WEEK1_START, LocalDate.now()) + 1;
        return (int) Math.min(TOTAL_WEEKS, Math.max(1, weekNumber));
    }

    private void ensureTeamSeedData() {
        LocalDateTime now = LocalDateTime.now();

        // Ensure Carter has at least one public & private comment example if Carter already has runs without comments
        List<RunEntry> carterRuns = runEntryRepository.findByAthleteName("Carter");
        if (!carterRuns.isEmpty()) {
            boolean anyComment = carterRuns.stream()
                    .anyMatch(r -> normalizeText(r.getPublicComment()) != null
                            || normalizeText(r.getPrivateComment()) != null);
            if (!anyComment) {
                RunEntry first = carterRuns.get(0);
                first.setPublicComment("Solid Week 1 opener on the river trail with the squad.");
                first.setPrivateComment("Calves felt a tiny bit tight in mile 1, loosened up after strides.");
                if (first.getUpdatedAt() == null) {
                    first.setUpdatedAt(now.minusMinutes(18));
                }
                runEntryRepository.save(first);
                if (carterRuns.size() > 1) {
                    RunEntry second = carterRuns.get(1);
                    second.setPublicComment("Strong 12-miler, locked into rhythm on the back half.");
                    if (second.getUpdatedAt() == null) {
                        second.setUpdatedAt(now.minusHours(3));
                    }
                    runEntryRepository.save(second);
                }
            }
        }

        // Seed the 4 preview teammates if they do not have runs yet this season
        if (runEntryRepository.findByAthleteName("Lanse").isEmpty()) {
            saveSeedRuns(List.of(
                    makeRun("Lanse", "2026-11-30", "Run 1", 8.5, "6:35", "55:58", "Normal Run", "Adidas Adistar",
                            "Crisp morning miles, felt super smooth.", "Resting HR 47 bpm — great recovery.", now.minusDays(14)),
                    makeRun("Lanse", "2026-12-01", "Run 1", 10.0, "6:12", "1:02:00", "Workout", "Nike Vaporfly 3",
                            "5x1K threshold reps on grass with Marcus!", "Felt controlled through rep 5.", now.minusDays(13)),
                    makeRun("Lanse", "2026-12-02", "Run 1", 7.0, "6:52", "48:04", "Recovery", "Nike Vomero",
                            "Easy shakeout loop.", null, now.minusDays(12)),
                    makeRun("Lanse", "2026-12-03", "Run 1", 9.0, "6:40", "1:00:00", "Normal Run", "Adidas Adistar",
                            "Rolling hills out by the lake.", "Hydrate better before afternoon sessions.", now.minusDays(11)),
                    makeRun("Lanse", "2026-12-04", "Run 1", 8.0, "6:28", "51:44", "Tempo", "Adidas Adistar",
                            "4-mile progression finish felt dialed in.", null, now.minusDays(10)),
                    makeRun("Lanse", "2026-12-05", "Run 1", 13.5, "6:38", "1:29:33", "Long Run", "Nike Vomero",
                            "Best long run of the block! Closed the last 2 miles fast.", "Gel at mile 7 worked great.", now.minusDays(9)),
                    makeRun("Lanse", "2026-12-07", "Run 1", 11.0, "6:18", "1:09:18", "Workout", "Nike Vaporfly 3",
                            "Week 2 cruise intervals on the track.", "Left hamstring felt 100% solid.", now.minusDays(4)),
                    makeRun("Lanse", "2026-12-09", "Run 1", 14.0, "6:42", "1:33:48", "Long Run", "Adidas Adistar",
                            "14 miles steady with the varsity group.", null, now.minusMinutes(42))
            ));
        }

        if (runEntryRepository.findByAthleteName("Marcus").isEmpty()) {
            saveSeedRuns(List.of(
                    makeRun("Marcus", "2026-11-30", "Run 1", 9.0, "6:30", "58:30", "Normal Run", "Nike Vomero",
                            "Kicking off Week 1 with the lead pack.", "Arch felt slightly sore, rolled it out.", now.minusDays(14)),
                    makeRun("Marcus", "2026-12-01", "Run 1", 11.5, "6:08", "1:10:32", "Workout", "Nike Vaporfly 3",
                            "6x1 mile repeats @ threshold — team energy was awesome.", "Hit 5:14 avg across all 6.", now.minusDays(13)),
                    makeRun("Marcus", "2026-12-02", "Run 1", 7.5, "6:55", "51:53", "Recovery", "Nike Vomero",
                            null, "Kept effort super easy, 8.5h sleep.", now.minusDays(12)),
                    makeRun("Marcus", "2026-12-03", "Run 1", 9.5, "6:36", "1:02:42", "Normal Run", "Adidas Adistar",
                            "Windy midweek aerobic run.", null, now.minusDays(11)),
                    makeRun("Marcus", "2026-12-04", "Run 1", 8.0, "6:25", "51:20", "Tempo", "Adidas Adistar",
                            "Fartlek 10x1 min on / 1 min off.", "Felt sharp on the pickups.", now.minusDays(10)),
                    makeRun("Marcus", "2026-12-05", "Run 1", 14.5, "6:34", "1:35:13", "Long Run", "Nike Vomero",
                            "Negative split the back half on the dirt trails.", "Zero arch pain with new insoles.", now.minusDays(9)),
                    makeRun("Marcus", "2026-12-08", "Run 1", 10.5, "6:15", "1:05:38", "Workout", "Nike Vaporfly 3",
                            "Week 2 tempo 5 miles @ 5:22 pace.", "Need extra electrolytes on humid days.", now.minusHours(3))
            ));
        }

        if (runEntryRepository.findByAthleteName("Julian").isEmpty()) {
            saveSeedRuns(List.of(
                    makeRun("Julian", "2026-11-30", "Run 1", 6.5, "6:48", "44:12", "Normal Run", "Adidas Adistar",
                            "Easy opener + core circuit.", null, now.minusDays(14)),
                    makeRun("Julian", "2026-12-01", "Run 1", 8.5, "6:20", "53:50", "Workout", "Nike Vaporfly 3",
                            "8x400m @ 1500m rhythm — snappy turnover!", "Hit 64s smoothly without straining.", now.minusDays(13)),
                    makeRun("Julian", "2026-12-02", "Run 1", 6.0, "7:02", "42:12", "Recovery", "Nike Vomero",
                            "Soft grass recovery miles.", "Shins felt completely fine.", now.minusDays(12)),
                    makeRun("Julian", "2026-12-03", "Run 1", 7.5, "6:45", "50:38", "Normal Run", "Adidas Adistar",
                            "Smooth aerobic miles + 6 strides.", null, now.minusDays(11)),
                    makeRun("Julian", "2026-12-04", "Run 1", 6.5, "6:32", "42:28", "Tempo", "Adidas Adistar",
                            "20-minute threshold cruise on bike path.", null, now.minusDays(10)),
                    makeRun("Julian", "2026-12-05", "Run 1", 10.5, "6:50", "1:11:45", "Long Run", "Nike Vomero",
                            "First 10+ miler this season, felt strong!", "Eat breakfast 90 mins before long runs.", now.minusDays(9)),
                    makeRun("Julian", "2026-12-09", "Run 1", 9.0, "6:24", "57:36", "Workout", "Nike Vaporfly 3",
                            "Week 2 ladder 1200-800-400-800-1200.", "Closed the final 1200 hard.", now.minusHours(19))
            ));
        }

        if (runEntryRepository.findByAthleteName("David").isEmpty()) {
            saveSeedRuns(List.of(
                    makeRun("David", "2026-11-30", "Run 1", 7.0, "6:46", "47:22", "Normal Run", "Nike Vomero",
                            "Easy miles + hurdle mobility drills.", "Hip flexors felt much looser after drills.", now.minusDays(14)),
                    makeRun("David", "2026-12-01", "Run 1", 9.0, "6:18", "56:42", "Workout", "Nike Vaporfly 3",
                            "6x800m with barrier rhythm work.", null, now.minusDays(13)),
                    makeRun("David", "2026-12-02", "Run 1", 6.0, "7:00", "42:00", "Recovery", "Nike Vomero",
                            "Easy recovery jog with Julian.", null, now.minusDays(12)),
                    makeRun("David", "2026-12-03", "Run 1", 8.0, "6:44", "53:52", "Normal Run", "Adidas Adistar",
                            "Rolling park trails.", "Focus on relaxing shoulders on uphills.", now.minusDays(11)),
                    makeRun("David", "2026-12-04", "Run 1", 7.0, "6:30", "45:30", "Tempo", "Adidas Adistar",
                            "3-mile tempo + 4x150m strides.", null, now.minusDays(10)),
                    makeRun("David", "2026-12-05", "Run 1", 11.5, "6:45", "1:17:38", "Long Run", "Nike Vomero",
                            "11.5 miles with the team, awesome vibes.", "Ice bath after helped recovery.", now.minusDays(9)),
                    makeRun("David", "2026-12-07", "Run 1", 8.5, "6:38", "56:23", "Normal Run", "Adidas Adistar",
                            "Week 2 opener — legs feeling fresh.", "Check iron & sleep this week.", now.minusDays(2))
            ));
        }
    }

    private void saveSeedRuns(List<RunEntry> runs) {
        runEntryRepository.saveAll(runs);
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

    private String normalizeText(String text) {
        if (text == null) return null;
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
