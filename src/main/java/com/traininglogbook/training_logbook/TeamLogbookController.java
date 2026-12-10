package com.traininglogbook.training_logbook;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// REST controller powering the Team Logbook view directly from H2 AthleteAccount and RunEntry tables
@RestController
@RequestMapping("/api/team-logbook")
public class TeamLogbookController {

    private static final LocalDate SEASON_WEEK1_START = LocalDate.of(2026, 8, 24);
    private static final int TOTAL_WEEKS = 4;

    private final AthleteAccountRepository athleteAccountRepository;
    private final RunEntryRepository runEntryRepository;
    private final TrainingLogService trainingLogService;
    private final TeamDataInitializer teamDataInitializer;

    public TeamLogbookController(
            AthleteAccountRepository athleteAccountRepository,
            RunEntryRepository runEntryRepository,
            TrainingLogService trainingLogService,
            TeamDataInitializer teamDataInitializer) {
        this.athleteAccountRepository = athleteAccountRepository;
        this.runEntryRepository = runEntryRepository;
        this.trainingLogService = trainingLogService;
        this.teamDataInitializer = teamDataInitializer;
    }

    @GetMapping
    public Map<String, Object> getTeamLogbook(
            @RequestParam(defaultValue = "Carter") String viewer,
            @RequestParam(defaultValue = "recentlyUpdated") String sort) {

        teamDataInitializer.ensureStarterData();

        List<AthleteAccount> accounts = athleteAccountRepository.findAll();
        List<Map<String, Object>> athleteCards = new ArrayList<>();

        for (AthleteAccount account : accounts) {
            boolean isViewer = account.getName().equalsIgnoreCase(viewer);
            double weeklyGoal = account.getWeeklyGoal() != null ? account.getWeeklyGoal() : 55.0;
            List<RunEntry> allRuns = runEntryRepository.findByAthleteName(account.getName());

            double cumulativeMileage = trainingLogService.roundTwoDecimals(
                    allRuns.stream()
                            .mapToDouble(r -> r.getMileage() != null ? r.getMileage() : 0.0)
                            .sum());

            LocalDateTime latestRunUpdate = allRuns.stream()
                    .map(r -> r.getUpdatedAt() != null
                            ? r.getUpdatedAt()
                            : (r.getRunDate() != null ? r.getRunDate().atTime(17, 0) : LocalDateTime.MIN))
                    .max(Comparator.naturalOrder())
                    .orElse(LocalDateTime.MIN);

            LocalDateTime accountUpdate = account.getUpdatedAt() != null
                    ? account.getUpdatedAt()
                    : (account.getCreatedAt() != null ? account.getCreatedAt() : LocalDateTime.now().minusDays(7));

            LocalDateTime lastUpdated = latestRunUpdate.isAfter(accountUpdate) ? latestRunUpdate : accountUpdate;

            List<Map<String, Object>> weeksData = new ArrayList<>();
            double week1Total = 0.0;

            for (int w = 1; w <= TOTAL_WEEKS; w++) {
                LocalDate wStart = SEASON_WEEK1_START.plusWeeks(w - 1L);
                LocalDate wEnd = wStart.plusDays(6);

                WeeklySummary summary = trainingLogService.calculateWeeklySummary(
                        account.getName(), wStart, wEnd, weeklyGoal);

                if (w == 1) {
                    week1Total = summary.getTotalMileage();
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
                    // Enforce privacy server-side: private comments are ONLY returned to the signed-in owner
                    runDto.put("privateComment", isViewer ? normalizeText(run.getPrivateComment()) : null);
                    runDto.put("hasPrivateComment", normalizeText(run.getPrivateComment()) != null);
                    sanitizedRuns.add(runDto);
                }

                Map<String, Object> weekDto = new LinkedHashMap<>();
                weekDto.put("weekNumber", w);
                weekDto.put("startDate", wStart.toString());
                weekDto.put("endDate", wEnd.toString());
                weekDto.put("totalMileage", summary.getTotalMileage());
                weekDto.put("averagePace", summary.getAveragePace());
                weekDto.put("dailyTotals", summary.getDailyTotals());
                weekDto.put("runs", sanitizedRuns);
                weeksData.add(weekDto);
            }

            Map<String, Object> card = new LinkedHashMap<>();
            card.put("name", account.getName());
            card.put("eventGroup", account.getEventGroup());
            card.put("personalGoal", account.getPersonalGoal());
            card.put("teamGoal", TeamDataInitializer.SHARED_TEAM_GOAL);
            card.put("weeklyGoal", weeklyGoal);
            card.put("cumulativeMileage", cumulativeMileage);
            card.put("weeklyMileage", week1Total);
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
                    Comparator.comparing((Map<String, Object> a) -> ((String) a.get("name")).toLowerCase()));
            default -> athleteCards.sort(
                    Comparator.comparing((Map<String, Object> a) -> LocalDateTime.parse((String) a.get("lastUpdated")))
                            .reversed());
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("teamGoal", TeamDataInitializer.SHARED_TEAM_GOAL);
        response.put("viewer", viewer);
        response.put("sort", sort);
        response.put("athleteCount", athleteCards.size());
        response.put("athletes", athleteCards);
        return response;
    }

    private String normalizeText(String text) {
        if (text == null) return null;
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
