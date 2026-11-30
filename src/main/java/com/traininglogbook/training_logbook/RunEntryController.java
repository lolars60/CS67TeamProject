package com.traininglogbook.training_logbook;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// REST controller managing run entry CRUD operations and weekly summaries at /api/runs
@RestController
@RequestMapping("/api/runs")
public class RunEntryController {

    private final RunEntryRepository runEntryRepository;
    private final TrainingLogService trainingLogService;

    // Injects the run repository and training log business logic service
    public RunEntryController(RunEntryRepository runEntryRepository, TrainingLogService trainingLogService) {
        this.runEntryRepository = runEntryRepository;
        this.trainingLogService = trainingLogService;
    }

    // GET /api/runs - Returns runs filtered by optional athleteName and date range
    @GetMapping
    public List<RunEntry> getRuns(
            @RequestParam(required = false) String athleteName,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {

        boolean hasAthlete = athleteName != null && !athleteName.isBlank();
        boolean hasDates = startDate != null && endDate != null;

        List<RunEntry> runs;
        if (hasAthlete && hasDates) {
            runs = runEntryRepository.findByAthleteNameAndRunDateBetween(athleteName, startDate, endDate);
        } else if (hasAthlete) {
            runs = runEntryRepository.findByAthleteName(athleteName);
        } else if (hasDates) {
            runs = runEntryRepository.findByRunDateBetween(startDate, endDate);
        } else {
            runs = runEntryRepository.findAll();
        }

        runs.sort(
                Comparator.comparing(RunEntry::getRunDate, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(RunEntry::getSessionSlot, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(RunEntry::getId, Comparator.nullsLast(Comparator.naturalOrder())));
        return runs;
    }

    // GET /api/runs/summary - Returns weekly KPIs and daily log totals computed in Java
    @GetMapping("/summary")
    public WeeklySummary getWeeklySummary(
            @RequestParam(required = false) String athleteName,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(defaultValue = "65") double goal) {
        return trainingLogService.calculateWeeklySummary(athleteName, startDate, endDate, goal);
    }

    // POST /api/runs - Auto-fills missing metrics, sets defaults, and saves a new run
    @PostMapping
    public ResponseEntity<RunEntry> createRun(@RequestBody RunEntry runEntry) {
        if (runEntry.getRunDate() == null) {
            runEntry.setRunDate(LocalDate.now());
        }
        if (runEntry.getSessionSlot() == null || runEntry.getSessionSlot().isBlank()) {
            runEntry.setSessionSlot("AM");
        }
        if (runEntry.getWorkoutType() == null || runEntry.getWorkoutType().isBlank()) {
            runEntry.setWorkoutType("Easy");
        }
        if (runEntry.getAthleteName() == null || runEntry.getAthleteName().isBlank()) {
            runEntry.setAthleteName("Athlete");
        }
        if (runEntry.getUpdatedAt() == null) {
            runEntry.setUpdatedAt(java.time.LocalDateTime.now());
        }

        // Backend auto-calculation ensures complete, consistent metrics in H2
        trainingLogService.autoFillRunMetrics(runEntry);

        RunEntry saved = runEntryRepository.save(runEntry);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    // PUT /api/runs/{id} - Updates an existing run in place and auto-fills missing metrics
    @PutMapping("/{id}")
    public ResponseEntity<RunEntry> updateRun(@PathVariable Long id, @RequestBody RunEntry incoming) {
        return runEntryRepository.findById(id)
                .map(existing -> {
                    existing.setAthleteName(incoming.getAthleteName() != null && !incoming.getAthleteName().isBlank()
                            ? incoming.getAthleteName()
                            : (existing.getAthleteName() != null ? existing.getAthleteName() : "Athlete"));
                    existing.setRunDate(incoming.getRunDate() != null ? incoming.getRunDate() : existing.getRunDate());
                    existing.setSessionSlot(incoming.getSessionSlot() != null && !incoming.getSessionSlot().isBlank()
                            ? incoming.getSessionSlot()
                            : "AM");
                    existing.setMileage(incoming.getMileage());
                    existing.setPace(incoming.getPace());
                    existing.setTotalTime(incoming.getTotalTime());
                    existing.setWorkoutType(incoming.getWorkoutType() != null && !incoming.getWorkoutType().isBlank()
                            ? incoming.getWorkoutType()
                            : "Easy");
                    existing.setShoe(incoming.getShoe());
                    existing.setNotes(incoming.getNotes());
                    existing.setPublicComment(incoming.getPublicComment());
                    existing.setPrivateComment(incoming.getPrivateComment());
                    existing.setUpdatedAt(java.time.LocalDateTime.now());

                    trainingLogService.autoFillRunMetrics(existing);
                    RunEntry saved = runEntryRepository.save(existing);
                    return ResponseEntity.ok(saved);
                })
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    // DELETE /api/runs/{id} - Deletes a specific run entry by its primary key ID
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteRun(@PathVariable Long id) {
        if (!runEntryRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        runEntryRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}
