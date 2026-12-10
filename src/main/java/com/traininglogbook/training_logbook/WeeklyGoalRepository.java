package com.traininglogbook.training_logbook;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

// Repository for weekly mileage goals in H2
@Repository
public interface WeeklyGoalRepository extends JpaRepository<WeeklyGoal, Long> {

    List<WeeklyGoal> findByAthleteName(String athleteName);

    Optional<WeeklyGoal> findByAthleteNameAndWeekNumber(String athleteName, Integer weekNumber);
}
