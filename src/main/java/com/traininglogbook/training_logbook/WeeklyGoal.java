package com.traininglogbook.training_logbook;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

// Stores one mileage goal per athlete per season week
@Entity
@Table(
        name = "weekly_goals",
        uniqueConstraints = @UniqueConstraint(columnNames = {"athlete_name", "week_number"})
)
public class WeeklyGoal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "athlete_name", nullable = false)
    private String athleteName;

    @Column(name = "week_number", nullable = false)
    private Integer weekNumber;

    @Column(name = "mileage_goal", nullable = false)
    private Double mileageGoal;

    public WeeklyGoal() {
    }

    public WeeklyGoal(String athleteName, Integer weekNumber, Double mileageGoal) {
        this.athleteName = athleteName;
        this.weekNumber = weekNumber;
        this.mileageGoal = mileageGoal;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getAthleteName() {
        return athleteName;
    }

    public void setAthleteName(String athleteName) {
        this.athleteName = athleteName;
    }

    public Integer getWeekNumber() {
        return weekNumber;
    }

    public void setWeekNumber(Integer weekNumber) {
        this.weekNumber = weekNumber;
    }

    public Double getMileageGoal() {
        return mileageGoal;
    }

    public void setMileageGoal(Double mileageGoal) {
        this.mileageGoal = mileageGoal;
    }
}
