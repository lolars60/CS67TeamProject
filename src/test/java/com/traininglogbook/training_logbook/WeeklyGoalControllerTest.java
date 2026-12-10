package com.traininglogbook.training_logbook;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

@ExtendWith(MockitoExtension.class)
class WeeklyGoalControllerTest {

    @Mock
    private WeeklyGoalRepository weeklyGoalRepository;

    @InjectMocks
    private WeeklyGoalController weeklyGoalController;

    @Test
    void getWeeklyGoalsDefaultsBlankAthleteToCarter() {
        when(weeklyGoalRepository.findByAthleteName("Carter"))
                .thenReturn(List.of(new WeeklyGoal("Carter", 2, 48.5)));

        assertEquals(Map.of(2, 48.5), weeklyGoalController.getWeeklyGoals(" "));
    }

    @Test
    void upsertWeeklyGoalDefaultsBlankAthleteAndUpdatesExistingRow() {
        WeeklyGoal existing = new WeeklyGoal("Carter", 2, 55.0);
        when(weeklyGoalRepository.findByAthleteNameAndWeekNumber("Carter", 2))
                .thenReturn(Optional.of(existing));
        when(weeklyGoalRepository.save(existing)).thenReturn(existing);

        ResponseEntity<?> response = weeklyGoalController.upsertWeeklyGoal(new WeeklyGoal(" ", 2, 62.5));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertSame(existing, response.getBody());
        assertEquals(62.5, existing.getMileageGoal());
        verify(weeklyGoalRepository).save(existing);
    }

    @Test
    void upsertWeeklyGoalCreatesGoalForAthleteAndAcceptsSeasonBoundaryValues() {
        when(weeklyGoalRepository.findByAthleteNameAndWeekNumber("Marcus", 14))
                .thenReturn(Optional.empty());
        when(weeklyGoalRepository.save(any(WeeklyGoal.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        ResponseEntity<?> response = weeklyGoalController.upsertWeeklyGoal(new WeeklyGoal("Marcus", 14, 0.0));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        WeeklyGoal saved = (WeeklyGoal) response.getBody();
        assertEquals("Marcus", saved.getAthleteName());
        assertEquals(14, saved.getWeekNumber());
        assertEquals(0.0, saved.getMileageGoal());
    }

    @Test
    void upsertWeeklyGoalRejectsInvalidWeekAndNegativeMileage() {
        assertEquals(HttpStatus.BAD_REQUEST,
                weeklyGoalController.upsertWeeklyGoal(new WeeklyGoal("Carter", 15, 55.0)).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST,
                weeklyGoalController.upsertWeeklyGoal(new WeeklyGoal("Carter", 1, -0.5)).getStatusCode());
    }
}
