package com.traininglogbook.training_logbook;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// REST controller for daily comments, sleep, habits, cross-training, and injury logs
@RestController
@RequestMapping("/api/daily-logs")
public class DailyLogController {

    private final DailyLogRepository dailyLogRepository;

    public DailyLogController(DailyLogRepository dailyLogRepository) {
        this.dailyLogRepository = dailyLogRepository;
    }

    // GET /api/daily-logs - Returns matching daily logs sorted by logDate
    @GetMapping
    public List<DailyLog> getDailyLogs(
            @RequestParam(required = false) String athleteName,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {

        boolean hasAthlete = athleteName != null && !athleteName.isBlank();
        boolean hasDates = startDate != null && endDate != null;

        List<DailyLog> logs;
        if (hasAthlete && hasDates) {
            logs = dailyLogRepository.findByAthleteNameAndLogDateBetween(athleteName, startDate, endDate);
        } else if (hasDates) {
            logs = dailyLogRepository.findByLogDateBetween(startDate, endDate);
        } else if (hasAthlete) {
            logs = dailyLogRepository.findAll().stream()
                    .filter(log -> athleteName.equals(log.getAthleteName()))
                    .toList();
            logs = new java.util.ArrayList<>(logs);
        } else {
            logs = dailyLogRepository.findAll();
        }

        logs.sort(Comparator.comparing(DailyLog::getLogDate, Comparator.nullsLast(Comparator.naturalOrder())));
        return logs;
    }

    // PUT /api/daily-logs - Upserts a daily log by (athleteName, logDate)
    @PutMapping
    public ResponseEntity<DailyLog> upsertDailyLog(@RequestBody DailyLog incoming) {
        String athlete = (incoming.getAthleteName() == null || incoming.getAthleteName().isBlank())
                ? "Carter"
                : incoming.getAthleteName().trim();
        LocalDate date = incoming.getLogDate() != null ? incoming.getLogDate() : LocalDate.now();

        DailyLog target = dailyLogRepository.findByAthleteNameAndLogDate(athlete, date)
                .orElseGet(DailyLog::new);

        target.setAthleteName(athlete);
        target.setLogDate(date);
        target.setDailyComment(incoming.getDailyComment());
        target.setSleepHours(incoming.getSleepHours());
        target.setPtDone(incoming.isPtDone());
        target.setCoreDone(incoming.isCoreDone());
        target.setLiftDone(incoming.isLiftDone());
        target.setCrossTrainDone(incoming.isCrossTrainDone());
        target.setCrossTrainType(incoming.getCrossTrainType() != null && !incoming.getCrossTrainType().isBlank()
                ? incoming.getCrossTrainType()
                : "None");
        target.setCrossTrainMinutes(incoming.getCrossTrainMinutes() != null ? incoming.getCrossTrainMinutes() : 0.0);
        target.setCrossTrain2Done(incoming.isCrossTrain2Done());
        target.setCrossTrain2Type(incoming.getCrossTrain2Type() != null && !incoming.getCrossTrain2Type().isBlank()
                ? incoming.getCrossTrain2Type()
                : "None");
        target.setCrossTrain2Minutes(incoming.getCrossTrain2Minutes() != null ? incoming.getCrossTrain2Minutes() : 0.0);
        target.setInjuryArea(incoming.getInjuryArea() != null && !incoming.getInjuryArea().isBlank()
                ? incoming.getInjuryArea()
                : "None");
        target.setInjurySide(incoming.getInjurySide() != null && !incoming.getInjurySide().isBlank()
                ? incoming.getInjurySide()
                : "Bilateral");
        target.setInjuryPainLevel(incoming.getInjuryPainLevel() != null ? incoming.getInjuryPainLevel() : 0);
        target.setInjuryAction(incoming.getInjuryAction() != null && !incoming.getInjuryAction().isBlank()
                ? incoming.getInjuryAction()
                : "Cleared");
        target.setInjuryNotes(incoming.getInjuryNotes());

        DailyLog saved = dailyLogRepository.save(target);
        return ResponseEntity.ok(saved);
    }
}
