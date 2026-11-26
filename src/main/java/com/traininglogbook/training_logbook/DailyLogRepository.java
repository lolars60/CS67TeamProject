package com.traininglogbook.training_logbook;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

// Repository for reading and upserting daily log rows in H2
@Repository
public interface DailyLogRepository extends JpaRepository<DailyLog, Long> {

    // Finds the unique daily log for a given athlete and date
    Optional<DailyLog> findByAthleteNameAndLogDate(String athleteName, LocalDate logDate);

    // Finds daily logs for an athlete within a date range
    List<DailyLog> findByAthleteNameAndLogDateBetween(String athleteName, LocalDate startDate, LocalDate endDate);

    // Finds all daily logs within a date range
    List<DailyLog> findByLogDateBetween(LocalDate startDate, LocalDate endDate);
}
