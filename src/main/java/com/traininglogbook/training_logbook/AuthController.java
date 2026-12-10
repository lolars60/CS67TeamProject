package com.traininglogbook.training_logbook;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// Simple account sign-in, registration, and profile/goal management backed by H2
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AthleteAccountRepository athleteAccountRepository;
    private final RunEntryRepository runEntryRepository;
    private final DailyLogRepository dailyLogRepository;
    private final TrainingLogService trainingLogService;
    private final TeamDataInitializer teamDataInitializer;

    public AuthController(
            AthleteAccountRepository athleteAccountRepository,
            RunEntryRepository runEntryRepository,
            DailyLogRepository dailyLogRepository,
            TrainingLogService trainingLogService,
            TeamDataInitializer teamDataInitializer) {
        this.athleteAccountRepository = athleteAccountRepository;
        this.runEntryRepository = runEntryRepository;
        this.dailyLogRepository = dailyLogRepository;
        this.trainingLogService = trainingLogService;
        this.teamDataInitializer = teamDataInitializer;
    }

    public record LoginRequest(String name, String password) {
    }

    public record RegisterRequest(
            String name,
            String password,
            String eventGroup,
            String personalGoal,
            Double weeklyGoal) {
    }

    public record UpdateProfileRequest(
            String name,
            String eventGroup,
            String personalGoal,
            Double weeklyGoal) {
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody LoginRequest req) {
        teamDataInitializer.ensureStarterData();

        String name = req.name() == null ? "" : req.name().trim();
        String password = req.password() == null ? "" : req.password();

        if (name.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Please enter both your name and password."));
        }

        Optional<AthleteAccount> found = athleteAccountRepository.findByNameIgnoreCase(name);
        if (found.isEmpty() || !found.get().getPassword().equals(password)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid name or password."));
        }

        return ResponseEntity.ok(toAccountDto(found.get()));
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody RegisterRequest req) {
        teamDataInitializer.ensureStarterData();

        String name = req.name() == null ? "" : req.name().trim();
        String password = req.password() == null ? "" : req.password().trim();

        if (name.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Name and password are required."));
        }
        if (password.length() < 3) {
            return ResponseEntity.badRequest().body(Map.of("error", "Password must be at least 3 characters."));
        }
        if (athleteAccountRepository.existsByNameIgnoreCase(name)) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "An account with that name already exists. Please sign in instead."));
        }

        String eventGroup = (req.eventGroup() == null || req.eventGroup().isBlank())
                ? "Varsity XC & Track"
                : req.eventGroup().trim();
        String personalGoal = (req.personalGoal() == null || req.personalGoal().isBlank())
                ? "Stay consistent and hit weekly mileage targets"
                : req.personalGoal().trim();
        double weeklyGoal = (req.weeklyGoal() != null && req.weeklyGoal() > 0)
                ? req.weeklyGoal()
                : 50.0;

        AthleteAccount created = new AthleteAccount(name, password, eventGroup, personalGoal, weeklyGoal);
        AthleteAccount saved = athleteAccountRepository.save(created);
        return ResponseEntity.status(HttpStatus.CREATED).body(toAccountDto(saved));
    }

    @GetMapping("/account")
    public ResponseEntity<Map<String, Object>> getAccount(@RequestParam String name) {
        teamDataInitializer.ensureStarterData();
        return athleteAccountRepository.findByNameIgnoreCase(name.trim())
                .map(acc -> ResponseEntity.ok(toAccountDto(acc)))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Account not found.")));
    }

    @PutMapping("/profile")
    public ResponseEntity<Map<String, Object>> updateProfile(@RequestBody UpdateProfileRequest req) {
        teamDataInitializer.ensureStarterData();

        String name = req.name() == null ? "" : req.name().trim();
        if (name.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Account name is required."));
        }

        Optional<AthleteAccount> found = athleteAccountRepository.findByNameIgnoreCase(name);
        if (found.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Account not found."));
        }

        AthleteAccount account = found.get();
        if (req.eventGroup() != null && !req.eventGroup().isBlank()) {
            account.setEventGroup(req.eventGroup().trim());
        }
        if (req.personalGoal() != null && !req.personalGoal().isBlank()) {
            account.setPersonalGoal(req.personalGoal().trim());
        }
        if (req.weeklyGoal() != null && req.weeklyGoal() > 0 && req.weeklyGoal() <= 200) {
            account.setWeeklyGoal(req.weeklyGoal());
        }
        account.setUpdatedAt(LocalDateTime.now());

        AthleteAccount saved = athleteAccountRepository.save(account);
        return ResponseEntity.ok(toAccountDto(saved));
    }

    private Map<String, Object> toAccountDto(AthleteAccount account) {
        List<RunEntry> runs = runEntryRepository.findByAthleteName(account.getName());
        double cumulativeMileage = trainingLogService.roundTwoDecimals(
                runs.stream()
                        .mapToDouble(r -> r.getMileage() != null ? r.getMileage() : 0.0)
                        .sum());

        List<DailyLog> dailyLogs = dailyLogRepository.findAll().stream()
                .filter(l -> account.getName().equalsIgnoreCase(l.getAthleteName()))
                .toList();
        double cumulativeXt = trainingLogService.roundTwoDecimals(
                dailyLogs.stream()
                        .mapToDouble(l -> (l.getCrossTrainMinutes() != null ? l.getCrossTrainMinutes() : 0.0)
                                + (l.getCrossTrain2Minutes() != null ? l.getCrossTrain2Minutes() : 0.0))
                        .sum());

        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", account.getId());
        dto.put("name", account.getName());
        dto.put("eventGroup", account.getEventGroup());
        dto.put("personalGoal", account.getPersonalGoal());
        dto.put("weeklyGoal", account.getWeeklyGoal() != null ? account.getWeeklyGoal() : 55.0);
        dto.put("teamGoal", TeamDataInitializer.SHARED_TEAM_GOAL);
        dto.put("cumulativeMileage", cumulativeMileage);
        dto.put("cumulativeXtMinutes", cumulativeXt);
        return dto;
    }
}
