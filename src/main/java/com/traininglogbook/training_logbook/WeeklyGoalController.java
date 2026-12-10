package com.traininglogbook.training_logbook;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// REST controller for persisting an athlete's weekly mileage goals
@RestController
@RequestMapping("/api/weekly-goals")
public class WeeklyGoalController {

    private static final int TOTAL_WEEKS = 14;
    private final WeeklyGoalRepository weeklyGoalRepository;

    public WeeklyGoalController(WeeklyGoalRepository weeklyGoalRepository) {
        this.weeklyGoalRepository = weeklyGoalRepository;
    }

    @GetMapping
    public Map<Integer, Double> getWeeklyGoals(@RequestParam(required = false) String athleteName) {
        String athlete = normalizeAthleteName(athleteName);
        Map<Integer, Double> goals = new LinkedHashMap<>();
        weeklyGoalRepository.findByAthleteName(athlete).forEach(goal ->
                goals.put(goal.getWeekNumber(), goal.getMileageGoal()));
        return goals;
    }

    @PutMapping
    public ResponseEntity<?> upsertWeeklyGoal(@RequestBody WeeklyGoal incoming) {
        if (incoming == null || incoming.getWeekNumber() == null
                || incoming.getWeekNumber() < 1 || incoming.getWeekNumber() > TOTAL_WEEKS) {
            return ResponseEntity.badRequest().body("weekNumber must be between 1 and 14.");
        }
        if (incoming.getMileageGoal() == null || !Double.isFinite(incoming.getMileageGoal())
                || incoming.getMileageGoal() < 0) {
            return ResponseEntity.badRequest().body("mileageGoal must be a non-negative number.");
        }

        String athlete = normalizeAthleteName(incoming.getAthleteName());
        WeeklyGoal goal = weeklyGoalRepository
                .findByAthleteNameAndWeekNumber(athlete, incoming.getWeekNumber())
                .orElseGet(WeeklyGoal::new);
        goal.setAthleteName(athlete);
        goal.setWeekNumber(incoming.getWeekNumber());
        goal.setMileageGoal(incoming.getMileageGoal());
        return ResponseEntity.ok(weeklyGoalRepository.save(goal));
    }

    private String normalizeAthleteName(String athleteName) {
        return athleteName == null || athleteName.isBlank() ? "Carter" : athleteName.trim();
    }
}
