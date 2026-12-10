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

// REST controller powering the Team Logbook view from athlete accounts and run entries
@RestController
@RequestMapping("/api/team-logbook")
public class TeamLogbookController {

    private static final LocalDate SEASON_WEEK1_START = LocalDate.of(2026, 11, 30);
    private static final int TOTAL_WEEKS = 14;

    private final AthleteAccountRepository athleteAccountRepository;
    private final RunEntryRepository runEntryRepository;
    private final TrainingLogService trainingLogService;
    private final TeamDataInitializer teamDataInitializer;
    private final WeeklyGoalRepository weeklyGoalRepository;

    public TeamLogbookController(
            AthleteAccountRepository athleteAccountRepository,
            RunEntryRepository runEntryRepository,
            TrainingLogService trainingLogService,
            TeamDataInitializer teamDataInitializer,
            WeeklyGoalRepository weeklyGoalRepository) {
        this.athleteAccountRepository = athleteAccountRepository;
        this.runEntryRepository = runEntryRepository;
        this.trainingLogService = trainingLogService;
        this.teamDataInitializer = teamDataInitializer;
        this.weeklyGoalRepository = weeklyGoalRepository;
    }

    @GetMapping
    public Map<String, Object> getTeamLogbook(
            @RequestParam(defaultValue = "Carter") String viewer,
            @RequestParam(defaultValue = "recentlyUpdated") String sort) {

        teamDataInitializer.ensureStarterData();

        List<AthleteAccount> accounts = athleteAccountRepository.findAll();
        List<Map<String, Object>> athleteCards = new ArrayList<>();
        int currentWeek = getCurrentSeasonWeek();

        for (AthleteAccount account : accounts) {
            String athleteName = account.getName();
            boolean isViewer = athleteName.equalsIgnoreCase(viewer);
            double weeklyGoal = account.getWeeklyGoal() != null ? account.getWeeklyGoal() : 55.0;
            List<RunEntry> allRuns = runEntryRepository.findByAthleteName(athleteName);
            Map<Integer, Double> savedGoals = new LinkedHashMap<>();
            weeklyGoalRepository.findByAthleteName(athleteName).forEach(goal ->
                    savedGoals.put(goal.getWeekNumber(), goal.getMileageGoal()));

            double cumulativeMileage = trainingLogService.roundTwoDecimals(
                    allRuns.stream()
                            .mapToDouble(run -> run.getMileage() != null ? run.getMileage() : 0.0)
                            .sum());

            LocalDateTime latestRunUpdate = allRuns.stream()
                    .map(run -> run.getUpdatedAt() != null
                            ? run.getUpdatedAt()
                            : (run.getRunDate() != null ? run.getRunDate().atTime(17, 0) : LocalDateTime.MIN))
                    .max(Comparator.naturalOrder())
                    .orElse(LocalDateTime.MIN);
            LocalDateTime accountUpdate = account.getUpdatedAt() != null
                    ? account.getUpdatedAt()
                    : (account.getCreatedAt() != null ? account.getCreatedAt() : LocalDateTime.now().minusDays(7));
            LocalDateTime lastUpdated = latestRunUpdate.isAfter(accountUpdate) ? latestRunUpdate : accountUpdate;

            List<Map<String, Object>> weeksData = new ArrayList<>();
            double currentWeekTotal = 0.0;

            for (int week = 1; week <= TOTAL_WEEKS; week++) {
                LocalDate weekStart = SEASON_WEEK1_START.plusWeeks(week - 1L);
                LocalDate weekEnd = weekStart.plusDays(6);
                double weekGoal = savedGoals.getOrDefault(week, weeklyGoal);
                WeeklySummary summary = trainingLogService.calculateWeeklySummary(
                        athleteName, weekStart, weekEnd, weekGoal);

                if (week == currentWeek) {
                    currentWeekTotal = summary.getTotalMileage();
                }

                List<RunEntry> weekRuns = allRuns.stream()
                        .filter(run -> run.getRunDate() != null
                                && !run.getRunDate().isBefore(weekStart)
                                && !run.getRunDate().isAfter(weekEnd))
                        .sorted(Comparator.comparing(RunEntry::getRunDate)
                                .thenComparing(
                                        RunEntry::getSessionSlot,
                                        Comparator.nullsLast(Comparator.naturalOrder())))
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
                    runDto.put("privateComment", isViewer ? normalizeText(run.getPrivateComment()) : null);
                    runDto.put("hasPrivateComment", normalizeText(run.getPrivateComment()) != null);
                    sanitizedRuns.add(runDto);
                }

                Map<String, Object> weekDto = new LinkedHashMap<>();
                weekDto.put("weekNumber", week);
                weekDto.put("startDate", weekStart.toString());
                weekDto.put("endDate", weekEnd.toString());
                weekDto.put("totalMileage", summary.getTotalMileage());
                weekDto.put("weeklyGoal", weekGoal);
                weekDto.put("averagePace", summary.getAveragePace());
                weekDto.put("dailyTotals", summary.getDailyTotals());
                weekDto.put("runs", sanitizedRuns);
                weeksData.add(weekDto);
            }

            Map<String, Object> card = new LinkedHashMap<>();
            card.put("name", athleteName);
            card.put("eventGroup", account.getEventGroup());
            card.put("personalGoal", account.getPersonalGoal());
            card.put("teamGoal", TeamDataInitializer.SHARED_TEAM_GOAL);
            card.put("weeklyGoal", weeklyGoal);
            card.put("cumulativeMileage", cumulativeMileage);
            card.put("weeklyMileage", currentWeekTotal);
            card.put("lastUpdated", lastUpdated.toString());
            card.put("isCurrentViewer", isViewer);
            card.put("weeks", weeksData);
            athleteCards.add(card);
        }

        switch (sort == null ? "recentlyUpdated" : sort) {
            case "cumulativeMileage" -> athleteCards.sort(
                    Comparator.comparingDouble((Map<String, Object> athlete) ->
                            (Double) athlete.get("cumulativeMileage")).reversed());
            case "weeklyMileage" -> athleteCards.sort(
                    Comparator.comparingDouble((Map<String, Object> athlete) ->
                            (Double) athlete.get("weeklyMileage")).reversed());
            case "name" -> athleteCards.sort(
                    Comparator.comparing((Map<String, Object> athlete) ->
                            ((String) athlete.get("name")).toLowerCase()));
            default -> athleteCards.sort(
                    Comparator.comparing((Map<String, Object> athlete) ->
                            LocalDateTime.parse((String) athlete.get("lastUpdated"))).reversed());
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("teamGoal", TeamDataInitializer.SHARED_TEAM_GOAL);
        response.put("viewer", viewer);
        response.put("sort", sort);
        response.put("athleteCount", athleteCards.size());
        response.put("currentDate", LocalDate.now().toString());
        response.put("currentWeek", currentWeek);
        response.put("athletes", athleteCards);
        return response;
    }

    private int getCurrentSeasonWeek() {
        long weekNumber = ChronoUnit.WEEKS.between(SEASON_WEEK1_START, LocalDate.now()) + 1;
        return (int) Math.min(TOTAL_WEEKS, Math.max(1, weekNumber));
    }

    private String normalizeText(String text) {
        if (text == null) return null;
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
